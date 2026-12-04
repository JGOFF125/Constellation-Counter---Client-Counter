"use client";

import { useState } from "react";
import { parseSparkUsage, type SparkUsageDay } from "@/lib/spark-usage";
import FeaturePanel from "./FeaturePanel";

export default function SparkTicketScans() {
  const [days, setDays] = useState<SparkUsageDay[]>([]);
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const day = days.find((item) => item.date === date);
  const formatCount = (count: number) => count.toLocaleString("en-CA");

  async function openExport(file: File) {
    setLoading(true);
    setError("");
    setDays([]);
    try {
      const report = parseSparkUsage(await file.text());
      setDays(report);
      setDate(report[0].date);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not open the Spark CSV export");
    } finally {
      setLoading(false);
    }
  }

  return (
    <FeaturePanel
      eyebrow="Spark export"
      title="Ticket scans from CSV"
      description="Open an approved Spark export to see scan counts by report group. The file stays in this browser."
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
          <label>
            <span>CSV report date</span>
            <select value={day.date} onChange={(event) => setDate(event.currentTarget.value)}>
              {days.map(({ date }) => <option key={date} value={date}>{date}</option>)}
            </select>
          </label>
        )}
      </div>
      {loading && <p className="spark-export-status" role="status">Reading Spark CSV…</p>}
      {error && <p className="spark-export-status" role="alert">{error}</p>}
      {day && (
        <>
          <p className="spark-export-status" role="status"><strong>{formatCount(day.scans)} ticket scans</strong> on {day.date}</p>
          <table className="report-table" aria-label="Daily scans by report group">
            <thead><tr><th scope="col">Report group</th><th scope="col">Scans</th></tr></thead>
            <tbody>
              {day.groups.map(({ group, scans }) => (
                <tr key={group}><th scope="row">{group}</th><td>{formatCount(scans)}</td></tr>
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
                    <td>{group}</td>
                    <td>{formatCount(scans)}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </FeaturePanel>
  );
}
