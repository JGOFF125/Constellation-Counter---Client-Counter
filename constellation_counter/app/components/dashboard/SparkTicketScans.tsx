"use client";

import { useState } from "react";
import { parseSparkUsage, type SparkUsageDay } from "@/lib/spark-usage";
import FeaturePanel from "./FeaturePanel";

const groupNames: Readonly<Record<string, string>> = {
  "ADM-PAID": "Paid admissions",
  "ADM-COMP": "Complimentary admissions",
  MEMBERSHIP: "Memberships",
};

function groupName(group: string) {
  return Object.hasOwn(groupNames, group) ? groupNames[group] : group;
}

const formatCount = (count: number) => count.toLocaleString("en-CA");

export default function SparkTicketScans({
  day,
  onOpen,
}: {
  day: SparkUsageDay | undefined;
  onOpen: (days: SparkUsageDay[]) => void;
}) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function openExport(file: File) {
    setLoading(true);
    setError("");
    try {
      onOpen(parseSparkUsage(await file.text()));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not open the Spark CSV export");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {day && (
        <FeaturePanel
          eyebrow="Admissions"
          title="Ticket scans by category"
          description={`${formatCount(day.scans)} scans across ${day.groups.length} report groups`}
        >
          <table className="report-table" aria-label="Daily scans by report group">
            <thead><tr><th scope="col">Report group</th><th scope="col">Scans</th></tr></thead>
            <tbody>
              {day.groups.map(({ group, scans }) => (
                <tr key={group}><th scope="row">{groupName(group)}</th><td>{formatCount(scans)}</td></tr>
              ))}
            </tbody>
          </table>
          <details className="spark-export-intervals">
            <summary>15-minute breakdown</summary>
            <table className="report-table report-table--scan-intervals" aria-label="15-minute scans by report group">
              <thead><tr><th scope="col">Interval starts</th><th scope="col">Report group</th><th scope="col">Scans</th></tr></thead>
              <tbody>
                {day.intervals.flatMap(({ time, groups }) => groups.map(({ group, scans }) => (
                  <tr key={`${time}:${group}`}>
                    <th scope="row"><time dateTime={time}>{time}</time></th>
                    <td>{groupName(group)}</td>
                    <td>{formatCount(scans)}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </details>
        </FeaturePanel>
      )}
      <FeaturePanel
        eyebrow="Spark export"
        title="Import ticket scans"
        description="Choose a Spark CSV export. The file stays in this browser."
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
    </>
  );
}
