"use client";

import { useEffect, useState } from "react";
import { SelectDate } from "@/app/HistoryAndTrend/dateselector";
import type { DemoReport } from "@/lib/demo-data";
import type { LiveReport } from "@/lib/live-report";
import { replayClock, replayDuration, replayReport } from "@/lib/demo-replay";
import { count } from "@/lib/report-insights";
import type { SparkUsageDay } from "@/lib/spark-usage-report";
import AttendancePanel from "./AttendancePanel";
import SparkTicketScans from "./SparkTicketScans";
import TicketScanReport from "./TicketScanReport";
import SparkBrand from "../SparkBrand";

type View = "overview" | "attendance" | "tickets";

const views = [
  { id: "overview", label: "Overview", title: "Building at a glance" },
  { id: "attendance", label: "Attendance", title: "The flow of the day" },
  { id: "tickets", label: "Ticket sales", title: "Ticket sales and admissions" },
] as const;

const calgaryTime = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", timeStyle: "short" });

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
  const [paused, setPaused] = useState(false);
  const replaying = replayStart !== null || paused;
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
      if (minutes >= duration) {
        setReplayStart(null);
        setPaused(true);
        window.clearInterval(timer);
      }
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
        if (live && data.latest) {
          setLatest(data.latest);
          if (!date) setReport(previous => previous?.date === data.latest ? previous : null);
        }
        if (response.status === 401 || response.status === 403) setReport(null);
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

  function openView(next: View) {
    setView(next);
    document.getElementById("page-title")?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  const active = views.find((item) => item.id === view)!;

  const metrics = report ? [
    report.source === "live"
      ? { label: "Estimated occupancy", value: report.summary.estimatedOccupancy, detail: report.summary.estimatedOccupancy === null ? "Awaiting a baseline or complete readings" : "At the end of the latest reported interval" }
      : replaying
      ? { label: "Estimated occupancy now", value: report.summary.entrants - report.summary.exits, detail: "People inside at the simulated time" }
      : { label: "Peak estimated occupancy", value: report.summary.peakOccupancy, detail: "Largest estimated count inside" },
    { label: "Entries", value: report.records.length ? report.summary.entrants : null, detail: "Includes repeat crossings" },
    { label: "Exits", value: report.records.length ? report.summary.exits : null, detail: "Includes repeat crossings" },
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
                onClick={() => openView(item.id)}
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
            <h1 id="page-title" tabIndex={-1}>{active.title}</h1>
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
              setPaused(false);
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
              {liveDay && <span> · Last received {calgaryTime.format(new Date(liveDay.collectedAt))} Calgary time</span>}
            </p>
          ) : sparkDay ? (
            <p><strong>Spark export</strong><span>Recorded ticket scans from the CSV you opened</span></p>
          ) : (
            <p><strong>Demo data</strong><span>{replaying ? "5 minutes per second · Only completed intervals are shown" : "Simulated entrance readings and ticket scans"}</span></p>
          )}
          {demo && !sparkDay && duration > 0 && (
            <div className="replay-controls">
              {replaying && <label>
                {replayClock(demo, elapsed)} Calgary time
                <input type="range" min="0" max={duration} step="5" value={elapsed} aria-label="Simulation time"
                  aria-valuetext={replayClock(demo, elapsed)} onChange={event => {
                    setReplayStart(null);
                    setPaused(true);
                    setElapsed(Number(event.target.value));
                  }} />
              </label>}
              <button type="button" onClick={() => {
                if (replayStart !== null) {
                  setPaused(true);
                  setReplayStart(null);
                } else {
                  const resume = elapsed >= duration ? 0 : elapsed;
                  setElapsed(resume);
                  setPaused(false);
                  setReplayStart(performance.now() - resume * 200);
                }
              }}>
                {!replaying ? "Play simulated day" : !paused ? "Pause" : elapsed >= duration ? "Replay" : "Resume"}
              </button>
              {replaying && <button type="button" onClick={() => {
                setReplayStart(null);
                setPaused(false);
                setElapsed(0);
              }}>Full day</button>}
            </div>
          )}
        </div>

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
                    <p className="metric-value">{count(metric.value)}</p>
                    <p className="metric-detail">{metric.detail}</p>
                  </section>
                ))}
              </div>
              <div className="overview-panels">
                <AttendancePanel report={report} mode={exportMode} onOpen={() => openView("attendance")} />
                <TicketScanReport day={report.ticketScans} mode={exportMode} onOpen={() => openView("tickets")} />
              </div>
            </>
          )}
          {report && view === "attendance" && <AttendancePanel report={report} mode={exportMode} />}
          {view === "tickets" && (
            <>
              {ticketScans && <TicketScanReport key={(sparkDay ? "import" : exportMode) + ticketScans.date} day={ticketScans} mode={sparkDay ? "import" : exportMode} />}
              {!live && <SparkTicketScans day={sparkDay} onOpen={(days) => {
                if (days.length) {
                  setReplayStart(null);
                  setPaused(false);
                  setElapsed(0);
                }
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
