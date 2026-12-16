import { parse } from "csv-parse/browser/esm/sync";
import { summarizeSparkUsage } from "./spark-usage-report.ts";

const requiredColumns = ["ScanTime", "AccessCode", "AccessCodeName", "ReportGroup", "Qty"];

export function parseSparkUsage(csv: string) {
  const [header, ...rows]: string[][] = parse(csv, { bom: true, skip_empty_lines: true, trim: true });
  if (!header || new Set(header).size !== header.length || requiredColumns.some((column) => !header.includes(column))) {
    throw new Error("Choose the Spark CSV export with ScanTime, AccessCode, AccessCodeName, ReportGroup and Qty");
  }
  if (!rows.length) throw new Error("This export has no ticket scan rows");

  // Busco las columnas por nombre aunque cambien de orden
  const timeIndex = header.indexOf("ScanTime");
  const groupIndex = header.indexOf("ReportGroup");
  const nameIndex = header.indexOf("AccessCodeName");
  const netIndex = header.indexOf("ScannedNetCents");
  const qtyIndex = header.indexOf("Qty");
  return summarizeSparkUsage(rows.map((row) => ({
    ScanTime: row[timeIndex],
    ReportGroup: row[groupIndex],
    AccessCodeName: row[nameIndex],
    ScannedNetCents: netIndex < 0 ? undefined : /^\d+$/.test(row[netIndex]) ? Number(row[netIndex]) : NaN,
    Qty: /^\d+$/.test(row[qtyIndex].trim()) ? Number(row[qtyIndex]) : NaN,
  })));
}
