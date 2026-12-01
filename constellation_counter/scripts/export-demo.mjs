import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { addDays, demoDate, isReportDate, makeDemoReport } from "../lib/demo-data.ts";
import { parseDemoExport } from "../lib/report-export.mjs";

const { values } = parseArgs({ options: {
  "end-date": { type: "string" },
  output: { type: "string" },
} });
const date = values["end-date"] ?? demoDate();
if (!isReportDate(date) || date > demoDate()) throw new Error("Choose a valid completed end date");

const days = Array.from({ length: 56 }, (_, index) => {
  const report = makeDemoReport(addDays(date, -index));
  return {
    date: report.date,
    readings: report.records.map(({ time, startsAt, entrants, exits }) => ({ time, startsAt, entrants, exits })),
    tickets: { admissionScans: report.tickets.admissionScans, byType: report.tickets.byType },
  };
});
const json = JSON.stringify({ version: 1, kind: "synthetic-demo", days }, null, 2);
parseDemoExport(json);
await writeFile(values.output ?? "demo-export.json", json + "\n", { flag: "wx" });
