import { useState } from "react";
import type { DemoReport } from "@/lib/demo-data";
import type { LiveAttendance, LiveReport } from "@/lib/live-report";
import { count, endTime, hourlyRows, peak } from "@/lib/report-insights";
import { attendanceCsv, downloadCsv } from "@/lib/daily-report-csv";
import FeaturePanel from "./FeaturePanel";
import Trend, { Switcher } from "./Trend";

function Readings({ rows, full }: { rows: LiveAttendance[]; full: boolean }) {
  const [newest, setNewest] = useState(true);
  const visible = full ? rows.slice() : rows.slice(-8);
  if (newest) visible.reverse();
  return <>
    <table className="report-table report-table--attendance" aria-label="Visitor flow by interval">
      <thead>
        <tr>
          <th scope="col" aria-sort={newest ? "descending" : "ascending"}>
            {full ? <button type="button" onClick={() => setNewest(!newest)} aria-label={newest ? "Sort oldest first" : "Sort newest first"}>From {newest ? "↓" : "↑"}</button> : "From"}
          </th>
          <th scope="col">In</th><th scope="col">Out</th>
          {full && <th scope="col">Net</th>}
          <th scope="col">Est. inside</th>
        </tr>
      </thead>
      <tbody>{visible.map(row => (
        <tr key={row.startsAt}>
          <th scope="row"><time dateTime={row.startsAt}>{row.time}</time></th>
          <td>{count(row.entrants)}</td><td>{count(row.exits)}</td>
          {full && <td>{row.entrants > row.exits ? "+" : ""}{count(row.entrants - row.exits)}</td>}
          <td>{count(row.occupancy)}</td>
        </tr>
      ))}</tbody>
    </table>
    <p className="muted">{full ? "Net is entries minus exits. Estimated occupancy is the count at the end of each interval." : "Up to eight readings, newest first"}</p>
  </>;
}

export default function AttendancePanel({ report, mode, onOpen, initialMetric = "flow" }: {
  initialMetric?: "flow" | "inside";
  report: DemoReport | LiveReport; mode: string; onOpen?: () => void;
}) {
  const [display, setDisplay] = useState("Chart");
  const [metric, setMetric] = useState<"flow" | "inside" | "exits">(initialMetric);
  const [period, setPeriod] = useState("All day");
  const [hourly, setHourly] = useState(false);
  const full = !onOpen;
  const combine = full && hourly && report.intervalMinutes === 15;
  const interval = combine ? 60 : report.intervalMinutes;
  const rows = (combine ? hourlyRows(report.records) : report.records).filter(row =>
    period === "All day" || (period === "Morning" ? row.time < "12:00" : row.time >= "12:00"));
  const busiest = peak(rows, row => row.entrants);
  const departures = peak(rows, row => row.exits);
  const inside = peak(rows, row => row.occupancy);
  const occupancy = metric === "inside";
  const map = display === "Time map";
  const intervalLabel = interval === 60 ? "Hourly" : "15-minute";
  const unknown = rows.some(row => row.occupancy === null);
  const download = <button className="download" type="button" disabled={!rows.length}
    onClick={() => downloadCsv(`attendance-${mode}-${report.date}-${interval}min-${period.toLowerCase().replace(" ", "-")}.csv`,
      attendanceCsv({ ...report, records: rows, intervalMinutes: interval }))}>
    Download attendance CSV
  </button>;
  return (
    <FeaturePanel eyebrow="People counter" title="Visitor flow"
      description={`${intervalLabel} readings · ${period === "All day" ? "Calgary time" : period}${!full && busiest ? " · Most entries at " + busiest.time : ""}`}>
      <div className="panel-controls">
        <Switcher label="Attendance view" options={["Chart", "Time map", "Table"]} value={display} onChange={setDisplay} />
        {full && <div className="filters">
          {display !== "Table" && <label className="measure-filter">Show<select value={!map && !occupancy ? "flow" : metric}
            onChange={event => setMetric(event.target.value as typeof metric)}>
            <option value="flow">{map ? "Entries" : "Entries & exits"}</option>
            {map && <option value="exits">Exits</option>}
            <option value="inside">People inside</option>
          </select></label>}
          <label>Time of day<select value={period} onChange={event => setPeriod(event.target.value)}>
            <option>All day</option><option>Morning</option><option>Afternoon</option>
          </select></label>
          {report.source === "synthetic" && <label>Interval<select value={hourly ? "60" : "15"} onChange={event => setHourly(event.target.value === "60")}>
            <option value="15">15 minutes</option><option value="60">Hourly</option>
          </select></label>}
        </div>}
      </div>
      {!rows.length ? <p className="chart-empty">{period !== "All day" ? "No complete readings for this period" :
        interval === 60 ? "The first full hour ends at 10:00 Calgary time" : "Waiting for the first 15-minute reading"}</p>
        : display === "Table" ? <Readings rows={rows} full={full} />
        : <>
          {occupancy && rows.every(row => row.occupancy === null)
            ? <p className="chart-empty">No occupancy estimate for this period</p>
            : <Trend date={report.date} key={period + interval} interval={interval} map={map}
              mapIndex={full ? (metric === "exits" ? 1 : 0) : undefined}
              label={occupancy ? "Estimated occupancy by interval" : "Entries and exits by interval"}
              labels={occupancy ? ["Estimated inside at end"] : ["Entries", "Exits"]}
              points={rows.map(row => ({ time: row.time, values: occupancy ? [row.occupancy] : [row.entrants, row.exits] }))} />}
          {full && <div className="insight-strip">
            <span>Most entries<strong>{busiest ? count(busiest.entrants) + " at " + busiest.time : "None"}</strong></span>
            <span>Most exits<strong>{departures ? count(departures.exits) + " at " + departures.time : "None"}</strong></span>
            <span>Peak est. inside<strong>{inside ? count(inside.occupancy) + " at " + endTime(inside.time, interval) : unknown ? "Unknown" : "0"}</strong></span>
          </div>}
        </>}
      {unknown && <p className="data-note">A dash means we can’t estimate occupancy. Check the opening count and any missing or inconsistent readings.</p>}
      <div className="panel-actions">
        {onOpen && <button type="button" onClick={onOpen}>View attendance →</button>}
        {download}
      </div>
    </FeaturePanel>
  );
}
