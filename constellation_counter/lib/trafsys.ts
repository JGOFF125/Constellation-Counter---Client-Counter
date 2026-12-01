import type { DemoReport } from "./demo-data";

// GetCustomerPast31Days returns hourly rows in site-local time
export interface TrafSysHourTraffic {
  StoreCode: string;
  Location: string;
  PeriodEnding: string;
  Ins: number;
  Outs: number;
}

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
