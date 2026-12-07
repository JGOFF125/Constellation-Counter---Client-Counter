import type { DemoReport } from "./demo-data";

// I keep the Traf-Sys hours in local time
export interface TrafSysHourTraffic {
  StoreCode: string;
  Location: string;
  PeriodEnding: string;
  Ins: number;
  Outs: number;
}

// Armo lecturas por hora para probar el formato de Traf-Sys
export function toTrafSysHours(report: DemoReport) {
  const hours: TrafSysHourTraffic[] = [];
  for (const record of report.records) {
    const end = Number(record.time.slice(0, 2)) + 1;
    const periodEnding = report.date + "T" + String(end).padStart(2, "0") + ":00:00";
    const previous = hours[hours.length - 1];
    if (previous?.PeriodEnding === periodEnding) {
      previous.Ins += record.entrants;
      previous.Outs += record.exits;
    } else {
      hours.push({
        StoreCode: report.sensor.siteCode,
        Location: report.sensor.location,
        PeriodEnding: periodEnding,
        Ins: record.entrants,
        Outs: record.exits,
      });
    }
  }
  return hours;
}
