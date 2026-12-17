"use client";

import { useState } from "react";
import { parseSparkUsage } from "@/lib/spark-usage";
import type { SparkUsageDay } from "@/lib/spark-usage-report";
import FeaturePanel from "./FeaturePanel";

export default function SparkTicketScans({
  day,
  onOpen,
}: {
  day: SparkUsageDay | undefined;
  onOpen: (days: SparkUsageDay[]) => void;
}) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Leo el CSV en el navegador y lo guardo en memoria
  async function openExport(file: File) {
    setLoading(true);
    setError("");
    try {
      onOpen(parseSparkUsage(await file.text()));
    } catch (error) {
      setError(error instanceof Error ? error.message : "This CSV wouldn’t open. Try choosing the file again");
    } finally {
      setLoading(false);
    }
  }

  return (
    <FeaturePanel
      eyebrow="Spark export"
      title="Import ticket scans"
      description="Open a Spark CSV to see your ticket scans. Your file stays in this browser"
    >
      <div className="spark-export-controls">
        <label>
          <span>Spark CSV file</span>
          <input type="file" accept=".csv,text/csv" disabled={loading} onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void openExport(file);
          }} />
        </label>
        {day && (
          <button type="button" disabled={loading} onClick={() => {
            setError("");
            onOpen([]);
          }}>Use demo data</button>
        )}
      </div>
      {loading && <p className="spark-export-status" role="status">Reading Spark CSV…</p>}
      {error && <p className="spark-export-status" role="alert">{error}</p>}
    </FeaturePanel>
  );
}
