import { createHash, timingSafeEqual } from "node:crypto";
import { demoReportResponse, reportHeaders } from "@/lib/demo-report-response";

const digest = (key: string) => createHash("sha256").update(key).digest();

export async function GET(request: Request) {
  // Pido la clave antes de devolver el reporte
  const key = process.env.CONSTELLATION_DEMO_API_KEY;
  if (!key || key.length < 32) {
    return Response.json({ message: "Demo API access is not configured" }, {
      status: 503,
      headers: reportHeaders,
    });
  }

  const provided = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!provided || !timingSafeEqual(digest(key), digest(provided))) {
    return Response.json({ message: "A valid API key is required" }, {
      status: 401,
      headers: { ...reportHeaders, "WWW-Authenticate": "Bearer" },
    });
  }

  return demoReportResponse(request);
}
