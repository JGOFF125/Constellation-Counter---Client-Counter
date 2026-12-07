import { Suspense } from "react";
import { connection } from "next/server";
import DashboardShell from "@/app/components/dashboard/DashboardShell";

// Leo el modo que se configura al arrancar la app en Azure
async function ConfiguredDashboard() {
  await connection();
  return <DashboardShell live={process.env.CONSTELLATION_MODE === "live"} />;
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p role="status">Loading dashboard</p>}>
      <ConfiguredDashboard />
    </Suspense>
  );
}
