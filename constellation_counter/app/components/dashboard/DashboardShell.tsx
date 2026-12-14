"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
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
  { id: "attendance", label: "Attendance", title: "Attendance" },
  { id: "tickets", label: "Ticket sales", title: "Ticket sales and scans" },
] as const;

function currentView(): View {
  return views.find(item => "#" + item.id === window.location.hash)?.id ?? "overview";
}

function listenForNavigation(update: () => void) {
  window.addEventListener("popstate", update);
  window.addEventListener("hashchange", update);
  return () => {
    window.removeEventListener("popstate", update);
    window.removeEventListener("hashchange", update);
  };
}

function SectionIcon({ view }: { view: View }) {
  const paths = {
    overview: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    attendance: "M3 20h18 M5 16V9 M12 16V4 M19 16v-5",
    tickets: "M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4z M15 5v2m0 4v2m0 4v2",
  };
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[view]} /></svg>;
}

const calgaryTime = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", timeStyle: "short" });

export default function DashboardShell({ live = false }: { live?: boolean }) {
  // Uso el mismo reporte en las tres vistas
  const view = useSyncExternalStore(listenForNavigation, currentView, () => "overview" as const);
  const [attendanceMetric, setAttendanceMetric] = useState<"flow" | "inside">("flow");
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

  function openView(next: View, metric: "flow" | "inside" = "flow") {
    if (next === "attendance" && view !== next) setAttendanceMetric(metric);
    // Conservo el historial para que funcione el botón de regresar del celular
    if (next !== view) {
      window.history.pushState(null, "", "#" + next);
      window.dispatchEvent(new Event("hashchange"));
    } else window.scrollTo(0, 0);
  }

  useEffect(() => {
    document.getElementById("page-title")?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [view]);

  function changeDate(nextDate: string) {
    if (nextDate === (date || latest)) return;
    setReplayStart(null);
    setPaused(false);
    setElapsed(0);
    setReport(null);
    setError("");
    setLoading(true);
    setDate(nextDate === latest ? "" : nextDate);
  }

  const active = views.find((item) => item.id === view)!;

  const metrics: {
    label: string; value: number | null; detail: string; destination?: View; inside?: boolean;
  }[] = report ? [
    report.source === "live"
      ? { label: "Estimated occupancy", inside: true, value: report.summary.estimatedOccupancy, detail: report.summary.estimatedOccupancy === null ? "Needs a starting count and all readings" : "At the end of the latest reported interval" }
      : replaying
      ? { label: "Estimated occupancy now", inside: true, value: report.summary.entrants - report.summary.exits, detail: "People inside at the simulated time" }
      : { label: "Peak estimated occupancy", inside: true, value: report.summary.peakOccupancy, detail: "Largest estimated count inside" },
    { label: "Entries", value: report.records.length ? report.summary.entrants : null, detail: "Includes repeat entries" },
    { label: "Exits", value: report.records.length ? report.summary.exits : null, detail: "Includes repeat exits" },
    { label: "Ticket scans", destination: "tickets", value: report.ticketScans.scans, detail: "All ticket types combined" },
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
                <SectionIcon view={item.id} />{item.label}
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
            onChange={changeDate}
          />}
        </div>

        <div className={demo && !sparkDay && !replaying ? "demo-notice compact" : "demo-notice"}>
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
                  <button type="button" className="metric-card" key={metric.label}
                    onClick={() => openView(metric.destination ?? "attendance", metric.inside ? "inside" : "flow")}>
                    <span className="metric-label">{metric.label}<span aria-hidden="true">›</span></span>
                    <span className="metric-value">{count(metric.value)}</span>
                    <span className="metric-detail">{metric.detail}</span>
                  </button>
                ))}
              </div>
              <div className="overview-panels">
                <AttendancePanel report={report} mode={exportMode} onOpen={() => openView("attendance")} />
                <TicketScanReport day={report.ticketScans} mode={exportMode} onOpen={() => openView("tickets")} />
              </div>
            </>
          )}
          {report && view === "attendance" && <AttendancePanel report={report} mode={exportMode} initialMetric={attendanceMetric} />}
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
