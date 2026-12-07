import "server-only";
import { demoDate, isReportDate } from "./demo-data";
import { getDemoReport } from "./demo-report-store";

export const reportHeaders = { "Cache-Control": "no-store" };

export async function demoReportResponse(request: Request) {
  const requestedDate = new URL(request.url).searchParams.get("date");
  // Uso el último día completo de Calgary por defecto
  const latest = demoDate();
  const date = requestedDate ?? latest;
  if (!isReportDate(date) || date > latest) {
    return Response.json({ message: "Choose a completed date in YYYY-MM-DD format" }, {
      status: 400,
      headers: reportHeaders,
    });
  }

  try {
    const report = await getDemoReport(date, requestedDate !== null);
    if (!report) {
      return Response.json({ message: "No demo report for this date" }, {
        status: 404,
        headers: reportHeaders,
      });
    }
    return Response.json(report, { headers: reportHeaders });
  } catch (error) {
    console.error("Demo report unavailable", error);
    return Response.json({ message: "Demo reports are temporarily unavailable" }, {
      status: 503,
      headers: reportHeaders,
    });
  }
}
