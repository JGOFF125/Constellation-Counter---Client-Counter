import { useRef, useState } from "react";
import type { SparkUsageDay } from "@/lib/spark-usage-report";
import { count, groupName, peak, pieSlices, rankedGroups, share, ticketSelection, ticketTrend, type SortOrder } from "@/lib/report-insights";
import { downloadCsv, ticketScansCsv } from "@/lib/daily-report-csv";
import FeaturePanel from "./FeaturePanel";
import Trend, { Switcher } from "./Trend";

const colors = ["#8524ab", "#007e79", "#de8624", "#5366c5", "#a69cb6"];

function TicketPie({ day }: { day: SparkUsageDay }) {
  if (!day.scans) return <p className="chart-empty">No scans to compare yet</p>;
  const slices = pieSlices(day);
  const stops = slices.map(({ scans }, i) => {
    const start = slices.slice(0, i).reduce((sum, row) => sum + row.scans, 0);
    return `${colors[i]} ${100 * start / day.scans}% ${100 * (start + scans) / day.scans}%`;
  });
  return <div className="ticket-pie">
    <div className="donut" aria-hidden="true" style={{ background: `conic-gradient(${stops.join(",")})` }}>
      <div><strong>{count(day.scans)}</strong>scans</div>
    </div>
    <ul>{slices.map(({ label, scans }, i) => <li key={i}>
      <i style={{ background: colors[i] }} /><span>{label}</span><b>{count(scans)}</b><span>{share(scans, day.scans)}</span>
    </li>)}</ul>
    {day.groups.filter(g => g.scans).length > 5 && <p className="muted">The four largest types are shown separately. Open Table to see every type.</p>}
  </div>;
}

function Categories({ day, selected, onChoose, onOpen, download }: {
  day: SparkUsageDay; selected: string; onChoose: (group: string) => void; onOpen?: () => void; download: React.ReactNode;
}) {
  const [display, setDisplay] = useState("Bars");
  const [order, setOrder] = useState<SortOrder>("most");
  const groups = rankedGroups(day, order);
  const max = Math.max(1, ...groups.map(row => row.scans));
  return <FeaturePanel eyebrow="Admissions" title="Ticket scans by category"
    description={`${count(day.scans)} scans across ${groups.length} ticket types`}>
    {!onOpen && display === "Bars" && <p className="category-hint">Select a bar to see when that ticket type was scanned.</p>}
    <div className="panel-controls">
      <Switcher label="Ticket chart" options={["Bars", "Pie", "Table"]} value={display} onChange={setDisplay} />
      {display !== "Pie" && <label>Sort by<select value={order} onChange={event => setOrder(event.target.value as SortOrder)}>
        <option value="most">Most scans</option><option value="fewest">Fewest scans</option><option value="name">Type A–Z</option>
      </select></label>}
    </div>
    {!groups.length ? <p className="chart-empty">No ticket scans reported yet</p>
      : display === "Pie" ? <TicketPie day={day} />
      : display === "Bars" ? <div className="rank-bars">
        {groups.map(({ group, scans }) => {
          const content = <><span>{groupName(group)}</span>
            <span className="bar-track"><span style={{ width: 100 * scans / max + "%" }} /></span>
            <b>{count(scans)}</b></>;
          return onOpen ? <div key={group}>{content}</div> :
            <button type="button" key={group} aria-pressed={selected === group}
              onClick={() => onChoose(selected === group ? "" : group)}>{content}</button>;
        })}
      </div> : <table className="report-table" aria-label="Daily scans by report group">
        <thead><tr>
          <th scope="col" aria-sort={order === "name" ? "ascending" : undefined}>Ticket type</th>
          <th scope="col" aria-sort={order === "name" ? undefined : order === "most" ? "descending" : "ascending"}>Scans</th>
          <th scope="col">Share</th>
        </tr></thead>
        <tbody>{groups.map(({ group, scans }) => (
          <tr key={group}><th scope="row">{groupName(group)}</th><td>{count(scans)}</td><td>{share(scans, day.scans)}</td></tr>
        ))}</tbody>
      </table>}
    {onOpen && <div className="panel-actions"><button type="button" onClick={onOpen}>View ticket sales →</button>{download}</div>}
  </FeaturePanel>;
}

export default function TicketScanReport({ day, mode, onOpen }: {
  day: SparkUsageDay; mode: string; onOpen?: () => void;
}) {
  const [type, setType] = useState("");
  const [display, setDisplay] = useState("Chart");
  const trendPanel = useRef<HTMLDivElement>(null);
  const selected = day.groups.some(row => row.group === type) ? type : "";
  const filtered = ticketSelection(day, selected);
  const trend = ticketTrend(day, selected);
  const busiest = peak(trend, row => row.values[0]);
  const source = mode === "live" ? "Spark live" : mode === "import" ? "Imported CSV" : "Demo";
  const download = <button type="button" className="download" disabled={!filtered.intervals.length}
    onClick={() => downloadCsv(`ticket-scans-${mode}-${day.date}${selected ? "-filtered" : ""}.csv`, ticketScansCsv(filtered, source))}>
    {selected ? "Download filtered CSV" : "Download ticket scans CSV"}
  </button>;
  function showTrend(group: string) {
    setType(group);
    if (window.matchMedia("(max-width: 1100px)").matches) {
      trendPanel.current?.focus({ preventScroll: true });
      trendPanel.current?.scrollIntoView({ block: "start" });
    }
  }
  const categories = <Categories day={day} selected={selected} onChoose={showTrend} onOpen={onOpen} download={download} />;
  if (onOpen) return categories;

  return <>
    <div className="ticket-layout">
      <div className="ticket-trend" tabIndex={-1} ref={trendPanel}>
        <FeaturePanel eyebrow="Every 15 minutes" title="Scans over time"
          description="Counts include repeat scans. Choose a ticket type to see when it was busiest.">
          <div className="panel-controls ticket-filter">
            <label>Ticket type<select value={selected} onChange={event => setType(event.target.value)}>
              <option value="">All ticket types</option>
              {rankedGroups(day, "name").map(({ group }) => <option value={group} key={group}>{groupName(group)}</option>)}
            </select></label>
            {selected && <button className="text-action" type="button" onClick={() => setType("")}>Clear filter</button>}
          </div>
          <Switcher label="Ticket trend" options={["Chart", "Time map"]} value={display} onChange={setDisplay} />
          <Trend date={day.date} points={trend} interval={15} label="Ticket scans by interval"
            ticketType={selected ? groupName(selected) : "All ticket types"} labels={["Scans"]} map={display === "Time map"} />
          <div className="insight-strip">
            <span>Scans<strong>{count(filtered.scans)}</strong></span>
            <span>Share of day<strong>{share(filtered.scans, day.scans)}</strong></span>
            <span>Most scans<strong>{busiest ? count(busiest.values[0]) + " at " + busiest.time : "None"}</strong></span>
          </div>
        </FeaturePanel>
      </div>
      {categories}
    </div>
    <FeaturePanel eyebrow="Ticket details" title="15-minute breakdown"
      description={`${selected ? groupName(selected) : "All ticket types"} · ${count(filtered.scans)} scans · Newest first`}>
      <div className="panel-actions breakdown-controls">
        <span>Scan times are shown in Calgary time</span>
        {download}
      </div>
      <details className="spark-export-intervals">
        <summary>Show scans by time and ticket type</summary>
        <table className="report-table report-table--scan-intervals" aria-label="15-minute scans by report group">
          <thead><tr><th scope="col">From</th><th scope="col">Ticket type</th><th scope="col">Scans</th></tr></thead>
          <tbody>
            {!filtered.intervals.length && <tr><td colSpan={3}>No scans reported for this selection</td></tr>}
            {filtered.intervals.flatMap(({ time, groups }) => groups.map(({ group, scans }) => (
              <tr key={time + ":" + group}>
                <th scope="row"><time dateTime={time}>{time}</time></th>
                <td>{groupName(group)}</td><td>{count(scans)}</td>
              </tr>
            )))}
          </tbody>
        </table>
      </details>
    </FeaturePanel>
  </>;
}
