import { demoReportResponse } from "@/lib/demo-report-response";

// This route serves only synthetic data for the existing demo login
export async function GET(request: Request) {
  return demoReportResponse(request);
}
