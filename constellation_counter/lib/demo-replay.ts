import type { DemoReport } from "./demo-data";

export function replayDuration(report: DemoReport) {
  return report.records.length * report.intervalMinutes;
}

export function replayReport(report: DemoReport, elapsedMinutes: number): DemoReport {
  const elapsed = Math.max(0, Math.min(elapsedMinutes, replayDuration(report)));
  if (elapsed === replayDuration(report)) return report;

  let entrants = 0;
  let exits = 0;
  const records: DemoReport["records"] = [];
  for (const record of report.records) {
    const minutes = elapsed - records.length * report.intervalMinutes;
    if (minutes <= 0) break;
    const fraction = Math.min(1, minutes / report.intervalMinutes);
    const intervalEntrants = Math.round(record.entrants * fraction);
    const intervalExits = Math.round(record.exits * fraction);
    entrants += intervalEntrants;
    exits += intervalExits;
    records.push({
      ...record,
      entrants: intervalEntrants,
      exits: intervalExits,
      occupancy: entrants - exits,
    });
  }

  const progress = report.summary.entrants ? entrants / report.summary.entrants : 0;
  const byType = report.tickets.byType.map((item) => ({
    ...item,
    sold: Math.floor(item.sold * progress),
  }));

  return {
    ...report,
    records,
    summary: {
      entrants,
      exits,
      peakOccupancy: Math.max(0, ...records.map((row) => row.occupancy)),
      estimatedOccupancyAtClose: entrants - exits,
    },
    tickets: {
      byType,
      sold: byType.reduce((sum, item) => sum + item.sold, 0),
      admissionScans: Math.floor(report.tickets.admissionScans * progress),
    },
  };
}

export function replayClock(report: DemoReport, elapsedMinutes: number) {
  const [hours, minutes] = report.records[0].time.split(":").map(Number);
  const minuteOfDay = hours * 60 + minutes + elapsedMinutes;
  return [Math.floor(minuteOfDay / 60), minuteOfDay % 60]
    .map((value) => String(value).padStart(2, "0")).join(":");
}
