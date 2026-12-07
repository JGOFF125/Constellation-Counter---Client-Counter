import type { DemoReport } from "./demo-data";
// Aquí tipifico lo que devuelve el lector de JSON
export function parseDemoExport(json: string): Map<string, Omit<DemoReport, "ticketScans">>;
