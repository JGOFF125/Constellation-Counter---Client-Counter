import { useId, useState } from "react";
import { count, endTime, minutes, mapSlots } from "@/lib/report-insights";

type Point = { time: string; values: (number | null)[] };

export function Switcher<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (selection: T) => void;
}) {
  return <div className="switcher" role="group" aria-label={label}>
    {options.map(item => <button key={item} type="button" aria-pressed={item === value}
      onClick={event => {
        onChange(item);
        // Dejo el gráfico a la vista al cambiar de pestaña en el celular
        if (window.matchMedia("(max-width: 760px)").matches) {
          event.currentTarget.parentElement?.scrollIntoView({ block: "start" });
        }
      }}>{item}</button>)}
  </div>;
}

export default function Trend({ points, labels, interval, label, date, ticketType, map = false, mapIndex }: {
  date: string;
  ticketType?: string;
  mapIndex?: number;
  map?: boolean;
  points: Point[]; labels: string[]; interval: number; label: string;
}) {
  const id = useId();
  const [selected, setSelected] = useState("");
  const [hover, setHover] = useState("");
  const [column, setColumn] = useState(0);
  if (!points.length) return <p className="chart-empty">Waiting for a complete interval</p>;
  const start = minutes(points[0].time);
  const span = minutes(points.at(-1)!.time) - start;
  const x = (time: string) => span ? 100 * (minutes(time) - start) / span : 50;
  const max = Math.max(1, ...points.flatMap(p => p.values.map(v => v ?? 0)));
  const scale = 10 ** Math.floor(Math.log10(max / 4));
  const step = Math.max(1, Math.ceil(max / 4 / scale) * scale);
  const y = (value: number) => 100 - value * 25 / step;
  const active = points.find(row => row.time === (hover || selected)) ?? points.at(-1)!;
  const index = points.indexOf(active);
  const metric = mapIndex ?? (column < labels.length ? column : 0);
  const ceiling = Math.max(1, ...points.map(row => row.values[metric] ?? 0));
  function choose(time: string) {
    setHover("");
    setSelected(time);
  }
  const detail = active.time + "–" + endTime(active.time, interval);
  const context = ticketType ?? (map || labels.length === 1 ? labels[metric] : "Entries & exits");
  const gaps = points.some((row, i) => i && minutes(row.time) - minutes(points[i - 1].time) > interval);
  const ticks = points.filter((_, i) => i === 0 || i === points.length - 1 ||
    (i === Math.floor(points.length / 2) && x(points[i].time) >= 24 && x(points[i].time) <= 76));
  return (
    <div className={map ? "trend is-map" : "trend"}>
      {map && mapIndex === undefined && labels.length > 1 && <label className="map-measure">Show
        <select value={metric} onChange={event => setColumn(Number(event.target.value))}>
          {labels.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </label>}
      <div className="time-reader">
        {(map || ticketType) && <div className="reading-context">
          <span>{context}</span>
          <time dateTime={date}>{new Date(date + "T12:00:00Z").toLocaleDateString("en-CA", {
            month: "short", day: "numeric", year: "numeric", timeZone: "America/Edmonton",
          })}</time>
        </div>}
        <div className="interval-picker">
          <button type="button" aria-label="Previous reading" disabled={index === 0}
            onClick={() => choose(points[index - 1].time)}>‹</button>
          <select aria-label="Choose a time" value={active.time} onChange={event => choose(event.target.value)}>
            {points.map(row => <option key={row.time} value={row.time}>{row.time}–{endTime(row.time, interval)}</option>)}
          </select>
          <button type="button" aria-label="Next reading" disabled={index === points.length - 1}
            onClick={() => choose(points[index + 1].time)}>›</button>
        </div>
        <div className="reading" aria-live={hover ? "off" : "polite"} aria-atomic="true">
          <span className="sr-only">{detail}</span>
          {labels.map((name, i) => <span key={name}>{!map && <i className={i ? "secondary" : ""} />}{name} <b>{count(active.values[i])}</b></span>)}
        </div>
      </div>
      {map ? <>
        <p className="map-hint">Darker blocks show higher counts. Tap a time for details.</p>
        <div className="time-map" role="group" aria-label={labels[metric] + " by time"}>
          {mapSlots(points, interval).map(({ time, row }) => {
            if (!row) return <span className="no-reading" key={time}>
              <span>{time}</span><b aria-hidden="true">—</b><span className="sr-only">No reading</span>
            </span>;
            const value = row.values[metric];
            const level = value === null ? "unknown" : Math.ceil(value / ceiling * 4);
            return <button key={row.time} type="button" data-level={level}
              aria-label={row.time + "–" + endTime(row.time, interval) + ", " + labels[metric] + " " + (value ?? "unknown")}
              aria-pressed={row === active} onClick={() => choose(row.time)}>
              <span>{row.time}</span><b>{count(value)}</b>
            </button>;
          })}
        </div>
      </> : <>
      <div className="plot">
        {[0, 1, 2, 3, 4].map(n => <div key={n} className="grid-rule" style={{ top: 25 * n + "%" }}>
          <span>{count(step * (4 - n))}</span>
        </div>)}
        {ticks.map(row => <span className="time-tick" key={row.time} style={{ left: x(row.time) + "%" }}>{row.time}</span>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="var(--purple)" stopOpacity=".16"/><stop offset="1" stopColor="var(--purple)" stopOpacity=".012"/>
          </linearGradient></defs>
          {labels.map((name, i) => {
            // Corto la línea si faltó una lectura
            const segments: { x: number; y: number }[][] = [];
            points.forEach((row, j) => {
              const v = row.values[i];
              if (v === null) return;
              const prev = points[j - 1];
              if (!prev || prev.values[i] === null || minutes(row.time) - minutes(prev.time) !== interval) segments.push([]);
              segments.at(-1)!.push({ x: x(row.time), y: y(v) });
            });
            return segments.map((line, j) => {
              const coords = line.map(p => p.x + "," + p.y).join(" ");
              return <g key={name + j}>
                {!i && <polygon points={line[0].x + ",100 " + coords + " " + line.at(-1)!.x + ",100"} fill={`url(#${id})`} />}
                <polyline points={coords} stroke={i ? "var(--teal)" : "var(--purple)"} strokeWidth="2.6"
                  vectorEffect="non-scaling-stroke" strokeDasharray={i ? "6 4" : undefined} strokeLinejoin="round" fill="none" />
              </g>;
            });
          })}
        </svg>
        <div className="cursor-line" style={{ left: x(active.time) + "%" }} />
        {points.map(row => row.values.map((v, i) => v !== null &&
          <i key={row.time + i} className={"plot-dot" + (i ? " secondary" : "") + (row === active ? " current" : "")}
            style={{ left: x(row.time) + "%", top: y(v) + "%" }} />))}
        <div className="plot-control" tabIndex={0} role="slider" aria-label={label}
          aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={index + 1}
          aria-valuetext={detail + ", " + labels.map((name, i) => name + " " + (active.values[i] ?? "unknown")).join(", ")}
          onKeyDown={event => {
            const keys: Record<string, number> = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: points.length - 1 };
            if (!Object.hasOwn(keys, event.key)) return;
            event.preventDefault();
            choose(points[Math.min(points.length - 1, Math.max(0, keys[event.key]))].time);
          }}
          onPointerMove={event => {
            const time = timeAt(event.currentTarget, event.clientX);
            if (event.pointerType === "mouse" && !event.buttons) setHover(time);
            else if (event.buttons) choose(time);
          }}
          onClick={event => choose(timeAt(event.currentTarget, event.clientX))}
          onPointerLeave={() => setHover("")} />
      </div>
      <p className="muted">Tap or slide along the chart to check a time.</p>
      </>}
      {gaps && <p className="data-note">Some readings are missing. A gap is different from a count of zero.</p>}
    </div>
  );

  function timeAt(target: HTMLElement, clientX: number) {
    const rect = target.getBoundingClientRect();
    const pos = 100 * (clientX - rect.left) / rect.width;
    return points.reduce((a, b) => Math.abs(x(a.time) - pos) < Math.abs(x(b.time) - pos) ? a : b).time;
  }
}
