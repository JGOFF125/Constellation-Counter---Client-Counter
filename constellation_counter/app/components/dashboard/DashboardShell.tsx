"use client";

import { useEffect, useState } from "react";
import { SelectDate } from "@/app/HistoryAndTrend/dateselector";
import type { DemoReport } from "@/lib/demo-data";
import type { LiveReport } from "@/lib/live-report";
import { replayClock, replayDuration, replayReport } from "@/lib/demo-replay";
import { attendanceCsv, downloadCsv, ticketScansCsv } from "@/lib/daily-report-csv";
import type { SparkUsageDay } from "@/lib/spark-usage-report";
import AttendanceCharts from "./AttendanceCharts";
import TicketValue from "./TicketValue";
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

const formatCount = (count: number | null) => count === null ? "-" : count.toLocaleString("en-CA");
const calgaryTime = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", timeStyle: "short" });

function AttendancePanel({ report, full }: { report: DemoReport | LiveReport; full: boolean }) {
  const [mode, setMode] = useState("Table");
  const busiest = report.records.reduce<LiveReport["records"][number] | undefined>(
    (peak, row) => !peak || row.entrants > peak.entrants ? row : peak, undefined,
  );
  // Pongo la última lectura arriba
  const rows = (full ? report.records.slice() : report.records.slice(-8)).reverse();
  const intervalLabel = report.intervalMinutes === 60 ? "Hourly" : "15-minute";

  const table = !full || mode === "Table";
  return (
    <FeaturePanel
      eyebrow="People counter"
      title="Visitor flow"
      description={busiest ? `${intervalLabel} readings · Busiest arrival interval started at ${busiest.time}` : report.source === "live" ? "Waiting for live readings from the people counters" : "Readings appear as the replay advances"}
    >
      {full && <div className="view-switch" role="group" aria-label="Attendance view">
        {["Table", "Graph", "By hour"].map(item =>
          <button key={item} type="button" onClick={() => setMode(item)} aria-pressed={mode === item}>{item}</button>)}
      </div>}
      {table ? <table className="report-table report-table--attendance">
        <thead>
          <tr><th scope="col">From</th><th scope="col">In</th><th scope="col">Out</th><th scope="col">Est. inside</th></tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={4}>Waiting for the first {report.intervalMinutes}-minute reading</td></tr>}
          {rows.map((row) => (
            <tr key={row.startsAt}>
              <th scope="row"><time dateTime={row.startsAt}>{row.time}</time></th>
              <td>{formatCount(row.entrants)}</td>
              <td>{formatCount(row.exits)}</td>
              <td>{formatCount(row.occupancy)}</td>
            </tr>
          ))}
        </tbody>
      </table> : <AttendanceCharts mode={mode} rows={report.records} interval={report.intervalMinutes} />}
      {!full && rows.length > 0 && <p className="muted">Showing up to eight intervals, newest first</p>}
    </FeaturePanel>
  );
}

export default function DashboardShell({ live = false }: { live?: boolean }) {
  // Uso el mismo reporte en las tres vistas
  const [view, setView] = useState<View>("overview");
  const [date, setDate] = useState("");
  const [latest, setLatest] = useState("");
  const [dailyReport, setReport] = useState<DemoReport | LiveReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [replayStart, setReplayStart] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [sparkDays, setSparkDays] = useState<SparkUsageDay[]>([]);
  const [sparkDate, setSparkDate] = useState("");
  // Uso el CSV importado solo en la vista de boletos
  const sparkDay = view === "tickets" ? sparkDays.find((day) => day.date === sparkDate) : undefined;
  const demo = dailyReport?.source === "synthetic" ? dailyReport : null;
  const liveDay = dailyReport?.source === "live" ? dailyReport : null;
  const duration = demo ? replayDuration(demo) : 0;
  const replaying = replayStart !== null;
  const report = demo && replaying ? replayReport(demo, elapsed) : dailyReport;
  const ticketScans = sparkDay ?? report?.ticketScans;
  // Exporto los datos del reporte que está abierto en el tablero
  const exportMode = live ? "live" : replaying ? "replay" : "demo";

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

    let next: number | undefined;
    async function loadReport() {
      try {
        const query = date ? "?" + new URLSearchParams({ date }) : "";
        const endpoint = live ? "/api/live/report" : "/api/demo/report";
        const response = await fetch(endpoint + query, { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (live && data.latest) setLatest(data.latest);
        if (!response.ok) throw new Error(data.message ?? "Unable to load the report");
        setReport(live ? data.report : data);
        setError("");
        if (!live && !date) setLatest(data.date);
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(error instanceof Error ? error.message : "Unable to load the report");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          // Busco datos nuevos sin volver a lanzar las consultas internas de Spark
          if (live) next = window.setTimeout(loadReport, 60_000);
        }
      }
    }

    loadReport();
    return () => {
      controller.abort();
      window.clearTimeout(next);
    };
  }, [date, live]);

  const active = views.find((item) => item.id === view)!;

  const metrics = report ? [
    report.source === "live"
      ? { label: "Estimated occupancy", value: report.summary.estimatedOccupancy, detail: "Based on the latest complete interval and a confirmed opening count" }
      : replaying
      ? { label: "Estimated occupancy now", value: report.summary.entrants - report.summary.exits, detail: "People inside at the simulated time" }
      : { label: "Peak estimated occupancy", value: report.summary.peakOccupancy, detail: "Largest estimated count inside" },
    { label: "Entries", value: report.source === "live" && !report.records.length ? null : report.summary.entrants, detail: "Includes repeat crossings" },
    { label: "Exits", value: report.source === "live" && !report.records.length ? null : report.summary.exits, detail: "Includes repeat crossings" },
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
              if (nextDate === (date || latest)) return;
              // Reinicio la simulación cuando cambio de día
              setReplayStart(null);
              setElapsed(0);
              setReport(null);
              setError("");
              setLoading(true);
              setDate(nextDate);
            }}
          />}
          {live && date && date !== latest && <button type="button" onClick={() => {
            setReport(null);
            setError("");
            setLoading(true);
            setDate("");
          }}>Back to today</button>}
        </div>

        <div className="demo-notice" role="note">
          <span className="notice-icon" aria-hidden="true">i</span>
          {live ? (
            <p>
              <strong>Spark live data</strong>
              <span>9:00 am to 4:00 pm Calgary time · {liveDay ? `${liveDay.intervalMinutes}-minute attendance and ` : ""}15-minute ticket scans</span>
              {liveDay && <span>Last received {calgaryTime.format(new Date(liveDay.collectedAt))} Calgary time</span>}
            </p>
          ) : sparkDay ? (
            <p><strong>Spark export</strong><span>Recorded ticket scans from the CSV you opened</span></p>
          ) : (
            <p><strong>Demo data</strong><span>Simulated entrance readings, ticket categories and admission scans</span></p>
          )}
        </div>

        {(dailyReport || sparkDay) && (
          <div className="replay-controls">
            {demo && !sparkDay && (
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
            {report && view !== "tickets" && (
              <button
                type="button"
                onClick={() => downloadCsv(`attendance-${exportMode}-${report.date}.csv`, attendanceCsv(report))}
              >
                Download attendance CSV
              </button>
            )}
            {view !== "attendance" && ticketScans && (
              <button
                type="button"
                onClick={() => downloadCsv(
                  `ticket-scans-${sparkDay ? "import" : exportMode}-${ticketScans.date}.csv`,
                  ticketScansCsv(ticketScans, live ? "Spark live" : sparkDay ? "Imported CSV" : "Demo"),
                )}
              >
                Download ticket scans CSV
              </button>
            )}
            {demo && !sparkDay && replaying && (
              <div className="replay-progress">
                <p><strong>{replayClock(demo, elapsed)} Calgary time</strong>
                  <span>{elapsed >= duration ? "Simulation complete" : "5 min per second · Updates every 15 min"}</span></p>
                <progress aria-label="Simulated day" max={duration} value={elapsed} />
              </div>
            )}
          </div>
        )}

        <div id="view-content" className="view-content" aria-busy={loading && !sparkDay}>
          {!sparkDay && loading && <p role="status">Loading report.</p>}
          {!sparkDay && error && <p role="alert">{error}</p>}
          {live && !loading && !error && !report && <p role="status">No Spark readings have been published for this date yet</p>}
          {liveDay?.delayed && <p role="status">The live feed is delayed. Showing the last report received</p>}
          {liveDay?.incompleteAttendance && <p role="status">Some counter intervals are missing. Attendance totals cover the readings received</p>}
          {report && view === "overview" && (
            <>
              <div className="metrics-grid">
                {metrics.map((metric) => (
                  <section className="metric-card" key={metric.label}>
                    <h3>{metric.label}</h3>
                    <p className="metric-value" key={metric.value}>{formatCount(metric.value)}</p>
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
              {ticketScans && <>
                <TicketValue key={exportMode + ticketScans.date + Boolean(sparkDay)}
                  day={ticketScans} imported={sparkDay ? sparkDays : undefined} live={live}
                  cutoff={sparkDay ? "24:00" : liveDay?.ticketCutoff ?? (demo && replaying
                    ? replayClock(demo, Math.floor(elapsed / 15) * 15) : "16:00")} />
                <TicketScanReport day={ticketScans} breakdown />
              </>}
              {!live && <SparkTicketScans day={sparkDay} onOpen={(days) => {
                setSparkDays(days);
                setSparkDate(days[0]?.date ?? "");
              }} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
