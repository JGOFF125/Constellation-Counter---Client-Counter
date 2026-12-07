import { demoReportResponse } from "@/lib/demo-report-response";

// I only serve demo data here
// Desde aquí le paso el reporte de demo al tablero
export async function GET(request: Request) {
  return demoReportResponse(request);
}
