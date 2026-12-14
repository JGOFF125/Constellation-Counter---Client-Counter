import { useId, useState } from "react";
import { count, endTime, minutes } from "@/lib/report-insights";

type Point = { time: string; values: (number | null)[] };

export function Switcher<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (selection: T) => void;
}) {
  return <div className="switcher" role="group" aria-label={label}>
    {options.map(item => <button key={item} type="button" aria-pressed={item === value}
      onClick={() => onChange(item)}>{item}</button>)}
  </div>;
}

export default function Trend({ points, labels, interval, label }: {
  points: Point[]; labels: string[]; interval: number; label: string;
}) {
  const id = useId();
  const [selected, setSelected] = useState("");
  if (!points.length) return <p className="chart-empty">Waiting for a complete interval</p>;
  const start = minutes(points[0].time);
  const span = minutes(points.at(-1)!.time) - start;
  const x = (time: string) => span ? 100 * (minutes(time) - start) / span : 50;
  const max = Math.max(1, ...points.flatMap(p => p.values.map(v => v ?? 0)));
  const scale = 10 ** Math.floor(Math.log10(max / 4));
  const step = Math.max(1, Math.ceil(max / 4 / scale) * scale);
  const y = (value: number) => 100 - value * 25 / step;
  const active = points.find(row => row.time === selected) ?? points.at(-1)!;
  const detail = active.time + "–" + endTime(active.time, interval);
  const gaps = points.some((row, i) => i && minutes(row.time) - minutes(points[i - 1].time) > interval);
  const ticks = points.filter((_, i) => i === 0 || i === points.length - 1 ||
    (i === Math.floor(points.length / 2) && x(points[i].time) >= 24 && x(points[i].time) <= 76));
  return (
    <div className="trend">
      <div className="reading">
        <strong>{detail}</strong>
        {labels.map((name, i) => <span key={name}><i className={i ? "secondary" : ""} />{name} <b>{count(active.values[i])}</b></span>)}
      </div>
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
          aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={points.indexOf(active) + 1}
          aria-valuetext={detail + ", " + labels.map((name, i) => name + " " + (active.values[i] ?? "unknown")).join(", ")}
          onKeyDown={event => {
            const index = points.indexOf(active);
            const keys: Record<string, number> = { ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1, Home: 0, End: points.length - 1 };
            if (!Object.hasOwn(keys, event.key)) return;
            event.preventDefault();
            setSelected(points[Math.min(points.length - 1, Math.max(0, keys[event.key]))].time);
          }}
          onPointerMove={event => {
            if (event.pointerType === "mouse") selectAt(event.currentTarget, event.clientX);
          }}
          onClick={event => selectAt(event.currentTarget, event.clientX)}
          onPointerLeave={event => { if (event.pointerType === "mouse") setSelected(""); }} />
      </div>
      <p className="muted">Interval start · Tap a point or use the arrow keys{gaps && " · Gaps indicate unreported intervals"}</p>
    </div>
  );

  function selectAt(target: HTMLElement, clientX: number) {
    const rect = target.getBoundingClientRect();
    const pos = 100 * (clientX - rect.left) / rect.width;
    setSelected(points.reduce((a, b) => Math.abs(x(a.time) - pos) < Math.abs(x(b.time) - pos) ? a : b).time);
  }
}
