import { connection } from "next/server";
import { isReportDate } from "@/lib/demo-data";
import { liveDate, liveReport } from "@/lib/live-report";
import { hasAzureStaffIdentity } from "@/lib/live-auth";

const headers = { "Cache-Control": "private, no-store" };
const reply = (data: unknown, status = 200) => Response.json(data, { headers, status });

export async function GET(request: Request) {
  // Leo la configuración del App Service al recibir la solicitud
  await connection();
  if (process.env.CONSTELLATION_MODE !== "live") return reply({ message: "Live reporting is disabled" }, 404);

  // Solo Azure agrega este encabezado al validar la cuenta del equipo
  if (!hasAzureStaffIdentity(request.headers)) {
    return reply({ message: "Sign in with your Spark staff account" }, 401);
  }

  const now = new Date();
  const latest = liveDate(now);
  const date = new URL(request.url).searchParams.get("date") ?? latest;
  if (!isReportDate(date) || date > latest) return reply({ message: "Choose a valid report date", latest }, 400);

  try {
    const container = process.env.LIVE_BLOB_CONTAINER_URL;
    const sas = process.env.LIVE_BLOB_READ_SAS;
    if (!container || !sas) throw new Error("Missing live storage settings");
    const url = new URL(container);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
      throw new Error("Invalid live storage endpoint");
    }
    url.pathname = url.pathname.replace(/\/$/, "") + "/" + date + ".json";
    url.search = sas;
    const response = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6000) });
    if (response.status === 404) return reply({ report: null, latest, date });
    if (!response.ok) throw new Error("Live storage request failed");
    return reply({ report: liveReport(await response.json(), date, now), latest, date });
  } catch {
    // Evito guardar enlaces con credenciales o datos del reporte en los logs
    console.error("Live attendance report unavailable");
    return reply({ message: "Live updates are taking longer than usual. The dashboard will try again shortly", latest, date }, 503);
  }
}

