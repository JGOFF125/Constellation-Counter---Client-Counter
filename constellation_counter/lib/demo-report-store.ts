import "server-only";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { demoCollection, makeDemoReport, type DemoReport } from "./demo-data";
import { makeDemoTicketScans } from "./demo-ticket-scans";
import { parseDemoExport } from "./report-export.mjs";

export async function getDemoReport(date: string, exactDate: boolean): Promise<DemoReport | undefined> {
  // En Azure uso datos generados para la demo
  switch (process.env.DEMO_STORE || "generated") {
    case "generated":
      return makeDemoReport(date);
    case "export": {
      const path = process.env.DEMO_EXPORT_FILE;
      if (!path || !isAbsolute(path)) throw new Error("DEMO_EXPORT_FILE must be an absolute path");
      const reports = parseDemoExport(await readFile(path, "utf8"));
      const key = exactDate ? date : [...reports.keys()].filter((day) => day <= date).sort().at(-1);
      const report = key && reports.get(key);
      return report ? { ...report, ticketScans: makeDemoTicketScans(report.date, report.records) } : undefined;
    }
    case "firestore": {
      const { demoDatabase } = await import("./firestore-demo");
      const reports = demoDatabase().collection(demoCollection);
      const result = exactDate
        ? await reports.doc(date).get()
        : (await reports.where("date", "<=", date).orderBy("date", "desc").limit(1).get()).docs[0];
      const data = result?.data();
      if (!data) return undefined;
      if (data.source !== "synthetic" || data.schemaVersion !== 1 || data.date !== result.id) {
        throw new Error("Unexpected demo document");
      }
      const report = data as DemoReport;
      return { ...report, ticketScans: report.ticketScans ?? makeDemoTicketScans(report.date, report.records) };
    }
    default:
      throw new Error("Unsupported DEMO_STORE");
  }
}
