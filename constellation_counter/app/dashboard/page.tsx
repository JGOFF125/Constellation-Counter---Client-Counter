import { connection } from "next/server";
import DashboardShell from "@/app/components/dashboard/DashboardShell";

// Aqu� monto el tablero con sus tres vistas
export default async function DashboardPage() {
  await connection();
  return <DashboardShell live={process.env.CONSTELLATION_MODE === "live"} />;
}
