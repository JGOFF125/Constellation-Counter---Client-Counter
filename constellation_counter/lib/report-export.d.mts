import type { DemoReport } from "./demo-data";
export function parseDemoExport(json: string): Map<string, Omit<DemoReport, "ticketScans">>;
