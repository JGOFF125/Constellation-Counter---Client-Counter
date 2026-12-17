import { useState } from "react";
import type { LiveAttendance } from "@/lib/live-report";

const palette = ["#7920a2","#007871","#cb6425","#4764ae","#b93974","#57832f","#8362c3"];
const count = (n: number) => n.toLocaleString("en-CA");

function ArrivalShare({ rows }: {rows: LiveAttendance[]}) {
  const total = rows.reduce((sum, r) => sum + r.entrants, 0);
  if (!total) return <p className="chart-empty">No entries to show yet</p>;
  const hours = new Map<string, number>();
  for (const row of rows) {
    const hour = row.time.slice(0, 2) + ":00";
    hours.set(hour, (hours.get(hour) ?? 0) + row.entrants);
  }
  let start = 0;
  const slices = [...hours].map(([hour, entries], i) => {
    const end = start + entries / total * 100;
    const color = palette[i % palette.length];
    const segment = color + " " + start + "% " + end + "%";
    start = end;
    return { hour, entries, color, segment };
  });
  return <figure>
    <figcaption className="chart-title">Share of entries by hour</figcaption>
    <div className="arrival-share">
      <div className="arrival-ring" aria-hidden="true" style={{background: "conic-gradient(" + slices.map(s => s.segment).join(",") + ")"}}>
        <div><strong>{count(total)}</strong>entries</div>
      </div>
      <ul aria-label="Entries by hour">
        {slices.map(s => <li key={s.hour}>
          <i style={{background: s.color}} />{s.hour}
          <strong>{count(s.entries)}</strong>
          <span>{(s.entries / total * 100).toFixed(1)}%</span>
        </li>)}
      </ul>
    </div>
  </figure>;
}

function FlowBars({ rows, interval }: {rows: LiveAttendance[]; interval: number}) {
  const [selected, select] = useState("");
  const step = interval * 60000;
  const first = rows[0];
  const last = rows[rows.length - 1];
  const start = Date.parse(first.startsAt) - (Number(first.time.slice(0, 2)) - 9) * 3600000 - Number(first.time.slice(3)) * 60000;
  const points = new Map(rows.map(r => [Date.parse(r.startsAt), r]));
  const slots = Array.from({length: 420 / interval}, (_, i) => {
    const timestamp = start + i * step;
    const label = new Date(Date.UTC(2000,0,1,9,i * interval)).toISOString().slice(11,16);
    return { label, row: points.get(timestamp), missing: !points.has(timestamp) && timestamp <= Date.parse(last.startsAt) };
  });
  const current = rows.find(r => r.time === selected) ?? last;
  const max = Math.max(1, ...rows.flatMap(r => [r.entrants, r.exits]));
  const tick = 10 ** Math.floor(Math.log10(max));
  const scale = Math.ceil(max / (2 * tick)) * 2 * tick;
  return <figure>
    <figcaption className="chart-title">Entries and exits every {interval} minutes</figcaption>
    <div className="flow-chart" aria-hidden="true">
      <div className="flow-scale"><span>{count(scale)}</span><span>{count(scale / 2)}</span><span>0</span></div>
      <div className="flow-plot" onPointerDown={e => {
        const box = e.currentTarget.getBoundingClientRect();
        const slot = slots[Math.floor((e.clientX - box.left) / box.width * slots.length)];
        if (slot?.row) select(slot.label);
      }}>
        {slots.map(({label, row, missing}, i) => <div key={label} className={missing ? "gap-slot" : current.time === label ? "selected-slot" : ""}
          onMouseEnter={() => { if (row) select(label); }}>
          {row && <>
            <i style={{height: row.entrants / scale * 100 + "%"}}/>
            <i style={{height: row.exits / scale * 100 + "%"}}/>
          </>}
          {i % (60 / interval) === 0 && <span>{label}</span>}
        </div>)}
      </div>
    </div>
    {slots.some(s => s.missing) && <p className="muted">Stripes show where we’re missing a reading</p>}
    <div className="reading" aria-live="polite">
      <label>From
        <select value={selected && selected !== last.time ? selected : ""} onChange={e => select(e.target.value)}>
          <option value="">Latest · {last.time}</option>
          {rows.slice(0,-1).reverse().map(r => <option key={r.time}>{r.time}</option>)}
        </select>
      </label>
      <span><i/>{count(current.entrants)} in</span>
      <span><i/>{count(current.exits)} out</span>
      <span>{current.occupancy === null ? "No estimate yet" : count(current.occupancy) + " est. inside"}</span>
    </div>
  </figure>;
}

export default function AttendanceCharts({rows, interval, mode}: {
  rows: LiveAttendance[]; interval: number; mode: string;
}) {
  if (!rows.length) return <p className="chart-empty">Waiting for the first complete reading</p>;
  return mode === "By hour" ? <ArrivalShare rows={rows}/> : <FlowBars rows={rows} interval={interval}/>;
}
