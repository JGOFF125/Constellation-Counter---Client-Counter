"use client";

import { useEffect, useState } from "react";
import { SelectDate } from "@/app/HistoryAndTrend/dateselector";
import type { DemoReport } from "@/lib/demo-data";
import { replayClock, replayDuration, replayReport } from "@/lib/demo-replay";
import { attendanceCsv, downloadCsv, ticketScansCsv } from "@/lib/daily-report-csv";
import type { SparkUsageDay } from "@/lib/spark-usage-report";
import FeaturePanel from "./FeaturePanel";
import SparkTicketScans from "./SparkTicketScans";
import TicketScanReport from "./TicketScanReport";
import SparkBrand from "../SparkBrand";

type View = "overview" | "attendance" | "tickets";

const views = [
  { id: "overview", label: "Overview", title: "Building at a glance" },
  { id: "attendance", label: "Attendance", title: "The flow of the day" },
  { id: "tickets", label: "Ticket sales", title: "Ticket sales and admissions" },
] as const;

const formatCount = (count: number) => count.toLocaleString("en-CA");

function AttendancePanel({ report, full }: { report: DemoReport; full: boolean }) {
  const busiest = report.records.reduce<DemoReport["records"][number] | undefined>(
    (peak, row) => !peak || row.entrants > peak.entrants ? row : peak, undefined,
  );
  // Pongo la última lectura arriba
  const rows = (full ? report.records.slice() : report.records.slice(-8)).reverse();

  return (
    <FeaturePanel
      eyebrow="People counter"
      title="Visitor flow"
      description={busiest ? `15-minute readings · Busiest arrival interval started at ${busiest.time}` : "Readings appear as the replay advances"}
    >
      <table className="report-table report-table--attendance">
        <thead>
          <tr><th scope="col">From</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Est. inside</th></tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={4}>Waiting for the first 15-minute reading</td></tr>}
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
      {!full && rows.length > 0 && <p className="muted">Showing up to eight intervals, newest first</p>}
    </FeaturePanel>
  );
}

export default function DashboardShell() {
  // Uso el mismo reporte en las tres vistas
  const [view, setView] = useState<View>("overview");
  const [date, setDate] = useState("");
  const [latest, setLatest] = useState("");
  const [dailyReport, setReport] = useState<DemoReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [replayStart, setReplayStart] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [sparkDays, setSparkDays] = useState<SparkUsageDay[]>([]);
  const [sparkDate, setSparkDate] = useState("");
  // Uso el CSV importado solo en la vista de boletos
  const sparkDay = view === "tickets" ? sparkDays.find((day) => day.date === sparkDate) : undefined;
  const duration = dailyReport ? replayDuration(dailyReport) : 0;
  const replaying = replayStart !== null;
  const dailyReportComplete = !replaying || elapsed >= duration;
  const report = dailyReport && replaying ? replayReport(dailyReport, elapsed) : dailyReport;
  const ticketScans = sparkDay ?? report?.ticketScans;

  useEffect(() => {
    if (replayStart === null || !duration) return;
    // Avanzo 5 minutos por segundo
    const timer = window.setInterval(() => {
      const minutes = Math.min(duration, Math.floor((performance.now() - replayStart) / 1000) * 5);
      setElapsed(minutes);
      if (minutes >= duration) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [replayStart, duration]);

  useEffect(() => {
    // Cancelo la consulta anterior si cambio de fecha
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
    replaying
      ? { label: "Estimated occupancy now", value: report.summary.entrants - report.summary.exits, detail: "People inside at the simulated time" }
      : { label: "Peak estimated occupancy", value: report.summary.peakOccupancy, detail: "Largest estimated count inside" },
    { label: "Entries", value: report.summary.entrants, detail: "Includes repeat crossings" },
    { label: "Exits", value: report.summary.exits, detail: "Includes repeat crossings" },
    { label: "Ticket scans", value: report.ticketScans.scans, detail: "Scans across all report groups" },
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
          {sparkDay ? (
            <div className="report-date">
              <label htmlFor="spark-report-date">Spark report date</label>
              <select id="spark-report-date" value={sparkDate} onChange={(event) => setSparkDate(event.target.value)}>
                {sparkDays.map(({ date }) => <option key={date} value={date}>{date}</option>)}
              </select>
            </div>
          ) : <SelectDate
            value={date || latest}
            latest={latest}
            onChange={(nextDate) => {
              if (nextDate === date) return;
              // Reinicio la simulación cuando cambio de día
              setReplayStart(null);
              setElapsed(0);
              setReport(null);
              setError("");
              setLoading(true);
              setDate(nextDate);
            }}
          />}
        </div>

        <div className="demo-notice" role="note">
          <span className="notice-icon" aria-hidden="true">i</span>
          {sparkDay ? (
            <p><strong>Spark export</strong><span>Recorded ticket scans from the CSV you opened</span></p>
          ) : (
            <p><strong>Demo data</strong><span>Simulated entrance readings, ticket categories and admission scans</span></p>
          )}
        </div>

        {(dailyReport || sparkDay) && (
          <div className="replay-controls">
            {dailyReport && !sparkDay && (
              <button
                type="button"
                onClick={() => {
                  setElapsed(0);
                  setReplayStart(replaying ? null : performance.now());
                }}
              >
                {replaying ? "Back to daily report" : "Play simulated day"}
              </button>
            )}
            {dailyReport && dailyReportComplete && view !== "tickets" && (
              <button
                type="button"
                onClick={() => downloadCsv(`attendance-demo-${dailyReport.date}.csv`, attendanceCsv(dailyReport))}
              >
                Download attendance CSV
              </button>
            )}
            {view === "tickets" && ticketScans && (sparkDay || dailyReportComplete) && (
              <button
                type="button"
                onClick={() => downloadCsv(
                  `ticket-scans-${sparkDay ? "import" : "demo"}-${ticketScans.date}.csv`,
                  ticketScansCsv(ticketScans, sparkDay ? "Imported CSV" : "Demo"),
                )}
              >
                Download ticket scans CSV
              </button>
            )}
            {dailyReport && !sparkDay && replaying && (
              <p>
                <strong>{replayClock(dailyReport, elapsed)} Calgary time</strong>
                {" · "}
                {elapsed >= duration ? "Simulation complete" : "5 simulated minutes per second · Reports update every 15 minutes"}
              </p>
            )}
          </div>
        )}

        <div id="view-content" className="view-content" aria-busy={loading && !sparkDay}>
          {!sparkDay && loading && <p role="status">Loading report…</p>}
          {!sparkDay && error && <p role="alert">{error}</p>}
          {report && view === "overview" && (
            <>
              <div className="metrics-grid">
                {metrics.map((metric) => (
                  <section className="metric-card" key={metric.label}>
                    <h3>{metric.label}</h3>
                    <p className="metric-value">{formatCount(metric.value)}</p>
                    <p className="metric-detail">{metric.detail}</p>
                  </section>
                ))}
              </div>
              <div className="overview-panels"><AttendancePanel report={report} full={false} /><TicketScanReport day={report.ticketScans} /></div>
            </>
          )}
          {report && view === "attendance" && <AttendancePanel report={report} full />}
          {view === "tickets" && (
            <>
              {ticketScans && <TicketScanReport day={ticketScans} breakdown />}
              <SparkTicketScans day={sparkDay} onOpen={(days) => {
                setSparkDays(days);
                setSparkDate(days[0]?.date ?? "");
              }} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
