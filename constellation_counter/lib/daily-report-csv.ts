import type { LiveReport } from "./live-report";
import type { DemoReport } from "./demo-data";
import type { SparkUsageDay } from "./spark-usage-report";

function csv(rows: (string | number)[][]) {
  return rows.map((row) => row.map((value) => {
    if (typeof value === "number") return value;
    // Trato los grupos importados como texto para abrirlos en Excel
    const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n") + "\r\n";
}

export function attendanceCsv(report: Pick<DemoReport | LiveReport, "date" | "source" | "timeZone" | "intervalMinutes" | "records">) {
  return csv([
    ["Report date", "Interval start (local)", "Time zone", "Interval start (UTC)", "Entries", "Exits", "Estimated occupancy", "Source", "Interval minutes"],
    ...report.records.map(({ time, startsAt, entrants, exits, occupancy }) => [
      report.date, time, report.timeZone, startsAt, entrants, exits, occupancy ?? "", report.source === "live" ? "Spark live" : "Demo", report.intervalMinutes,
    ]),
  ]);
}

export function ticketScansCsv(day: SparkUsageDay, source: "Demo" | "Imported CSV" | "Spark live") {
  // Conservo los códigos del reporte para comparar los totales
  return csv([
    ["ScanTime", "ReportGroup", "Qty", "Source"],
    ...day.intervals.flatMap(({ time, groups }) =>
      groups.map(({ group, scans }) => [day.date + " " + time + ":00", group, scans, source])),
  ]);
}

// Agrego la marca UTF-8 para que Excel lea bien los acentos
export function downloadCsv(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", content], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
