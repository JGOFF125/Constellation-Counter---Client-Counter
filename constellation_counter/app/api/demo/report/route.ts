import { demoReportResponse } from "@/lib/demo-report-response";

// I only serve demo data here
export async function GET(request: Request) {
  return demoReportResponse(request);
}
