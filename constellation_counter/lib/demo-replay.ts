import type { DemoReport } from "./demo-data";
import { sparkUsageDay } from "./spark-usage-report.ts";

export function replayDuration(report: DemoReport) {
  return report.records.length * report.intervalMinutes;
}

export function replayReport(report: DemoReport, elapsedMinutes: number): DemoReport {
  const elapsed = Math.max(0, Math.min(elapsedMinutes, replayDuration(report)));
  if (elapsed === replayDuration(report)) return report;

  // Solo cuento los bloques de 15 minutos que ya cerraron
  const intervals = Math.floor(elapsed / report.intervalMinutes);
  const records = report.records.slice(0, intervals);
  const entrants = records.reduce((sum, row) => sum + row.entrants, 0);
  const exits = records.reduce((sum, row) => sum + row.exits, 0);
  const lastTime = records.at(-1)?.time;
  // Alineo los escaneos con el último conteo de puerta
  const ticketScans = sparkUsageDay(
    report.date,
    lastTime ? report.ticketScans.intervals.filter(({ time }) => time <= lastTime) : [],
    report.ticketScans.groups.map(({ group }) => group),
  );

  const progress = report.summary.entrants ? entrants / report.summary.entrants : 0;
  const byType = report.tickets.byType.map((item) => ({
    ...item,
    sold: Math.floor(item.sold * progress),
  }));

  return {
    ...report,
    records,
    ticketScans,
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
