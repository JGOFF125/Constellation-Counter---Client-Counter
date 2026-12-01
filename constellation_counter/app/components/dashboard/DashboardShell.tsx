"use client";

import { useEffect, useState } from "react";
import { SelectDate } from "@/app/HistoryAndTrend/dateselector";
import type { DemoReport } from "@/lib/demo-data";
import FeaturePanel from "./FeaturePanel";
import SparkBrand from "../SparkBrand";

type View = "overview" | "attendance" | "tickets";

const views = [
  { id: "overview", label: "Overview", title: "Building at a glance" },
  { id: "attendance", label: "Attendance", title: "The flow of the day" },
  { id: "tickets", label: "Ticket sales", title: "Ticket sales and admissions" },
] as const;

const formatCount = (count: number) => count.toLocaleString("en-CA");

function AttendancePanel({ report, full }: { report: DemoReport; full: boolean }) {
  const busiest = report.records.reduce((peak, row) => row.entrants > peak.entrants ? row : peak);
  const rows = full ? report.records : report.records.slice(0, 8);

  return (
    <FeaturePanel
      eyebrow="People counter"
      title="Visitor flow"
      description={`15-minute readings · Busiest arrival interval started at ${busiest.time}`}
    >
      <table className="report-table">
        <thead>
          <tr><th scope="col">From</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Est. inside</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.startsAt}>
              <th scope="row"><time dateTime={row.startsAt}>{row.time}</time></th>
              <td>{formatCount(row.entrants)}</td>
              <td>{formatCount(row.exits)}</td>
              <td>{formatCount(row.occupancy)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!full && <p className="muted">Open Attendance to see the full day</p>}
    </FeaturePanel>
  );
}

function TicketPanel({ report }: { report: DemoReport }) {
  return (
    <FeaturePanel
      eyebrow="Admissions"
      title="Tickets by type"
      description={`${formatCount(report.tickets.sold)} tickets sold · ${formatCount(report.tickets.admissionScans)} admission scans`}
    >
      <table className="report-table">
        <thead><tr><th scope="col">Ticket type</th><th scope="col">Sold</th></tr></thead>
        <tbody>
          {report.tickets.byType.map((row) => (
            <tr key={row.type}><th scope="row">{row.type}</th><td>{formatCount(row.sold)}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        A family package counts as one sale. Scans also include admissions such as members and school groups
      </p>
    </FeaturePanel>
  );
}

export default function DashboardShell() {
  const [view, setView] = useState<View>("overview");
  const [date, setDate] = useState("");
  const [latest, setLatest] = useState("");
  const [report, setReport] = useState<DemoReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    async function loadReport() {
      try {
        const query = date ? "?" + new URLSearchParams({ date }) : "";
        const response = await fetch("/api/demo/report" + query, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message ?? "Unable to load the demo report");
        if (controller.signal.aborted) return;
        setReport(data);
        if (!date) setLatest(data.date);
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(error instanceof Error ? error.message : "Unable to load the demo report");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadReport();
    return () => controller.abort();
  }, [date]);

  const active = views.find((item) => item.id === view)!;

  const metrics = report ? [
    { label: "Peak estimated occupancy", value: report.summary.peakOccupancy, detail: "Largest estimated count inside", symbol: "◎" },
    { label: "Entries", value: report.summary.entrants, detail: "Includes repeat crossings", symbol: "↘" },
    { label: "Exits", value: report.summary.exits, detail: "Includes repeat crossings", symbol: "↗" },
    { label: "Tickets sold", value: report.tickets.sold, detail: "All sales categories", symbol: "▤" },
  ] : [];

  return (
    <div className="workspace">
      <aside className="sidebar" aria-label="Dashboard navigation">
        <div>
          <p className="sidebar-label">WORKSPACE</p>
          <nav className="section-nav" aria-label="Dashboard sections">
            {views.map((item) => (
              <button
                key={item.id}
                type="button"
                className={view === item.id ? "nav-item active" : "nav-item"}
                aria-current={view === item.id ? "page" : undefined}
                onClick={() => setView(item.id)}
              >
                {item.label}
                <span className="nav-arrow" aria-hidden="true">↗</span>
              </button>
            ))}
          </nav>
        </div>
        <div className="sidebar-bottom">
          <SparkBrand variant="wordmark" className="sidebar-logo" />
          <span className="sidebar-caption">Constellation Counter</span>
        </div>
      </aside>

      <div className="dashboard-content">
        <div className="page-heading">
          <div>
            <p className="eyebrow">TELUS SPARK · VISITOR INSIGHTS</p>
            <h1>{active.title}</h1>
          </div>
          <SelectDate
            value={date || latest}
            latest={latest}
            onChange={(nextDate) => {
              setReport(null);
              setError("");
              setLoading(true);
              setDate(nextDate);
            }}
          />
        </div>

        <div className="demo-notice" role="note">
          <span className="notice-icon" aria-hidden="true">i</span>
          <p><strong>Demo data</strong><span>Simulated entrance readings, ticket sales and admission scans</span></p>
        </div>

        <div id="view-content" className="view-content" aria-busy={loading}>
          {loading && <p role="status">Loading report…</p>}
          {error && <p role="alert">{error}</p>}
          {report && view === "overview" && (
            <>
              <div className="metrics-grid">
                {metrics.map((metric) => (
                  <section className="metric-card" key={metric.label}>
                    <div className="metric-top"><h3>{metric.label}</h3><span aria-hidden="true">{metric.symbol}</span></div>
                    <p className="metric-value">{formatCount(metric.value)}</p>
                    <p className="metric-detail">{metric.detail}</p>
                  </section>
                ))}
              </div>
              <div className="overview-panels"><AttendancePanel report={report} full={false} /><TicketPanel report={report} /></div>
            </>
          )}
          {report && view === "attendance" && <AttendancePanel report={report} full />}
          {report && view === "tickets" && <TicketPanel report={report} />}
        </div>
      </div>
    </div>
  );
}
