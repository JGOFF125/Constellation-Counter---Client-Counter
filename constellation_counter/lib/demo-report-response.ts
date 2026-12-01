import "server-only";
import { demoCollection, demoDate, isReportDate, makeDemoReport, type DemoReport } from "./demo-data";
import { demoDatabase } from "./firestore-demo";

export const reportHeaders = { "Cache-Control": "no-store" };

export async function demoReportResponse(request: Request) {
  const requestedDate = new URL(request.url).searchParams.get("date");
  const date = requestedDate ?? demoDate();
  if (!isReportDate(date) || date > demoDate()) {
    return Response.json({ message: "Choose a completed date in YYYY-MM-DD format" }, {
      status: 400,
      headers: reportHeaders,
    });
  }

  try {
    let report: DemoReport;
    if (process.env.DEMO_STORE === "firestore") {
      const reports = demoDatabase().collection(demoCollection);
      const result = requestedDate
        ? await reports.doc(date).get()
        : (await reports.where("date", "<=", date)
          .orderBy("date", "desc").limit(1).get()).docs[0];
      const data = result?.data();
      if (!data) {
        return Response.json({ message: "No demo report for this date" }, {
          status: 404,
          headers: reportHeaders,
        });
      }
      if (data.source !== "synthetic" || data.schemaVersion !== 1 || data.date !== result.id) {
        throw new Error("Unexpected demo document");
      }
      report = data as DemoReport;
    } else {
      report = makeDemoReport(date);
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
