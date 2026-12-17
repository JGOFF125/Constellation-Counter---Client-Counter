import { useEffect, useState } from "react";
import type { SparkUsageDay } from "@/lib/spark-usage-report";
import { fares, previousDate, ticketValue } from "@/lib/ticket-value";
import { groupName } from "./TicketScanReport";

const money = (cents: number) => (cents / 100).toLocaleString("en-CA", {style: "currency", currency: "CAD"});
const shortDate = (date: string) => new Date(date + "T12:00Z").toLocaleDateString("en-CA", {
  timeZone: "UTC", month: "short", day: "numeric",
});

type Props = { day: SparkUsageDay; imported?: SparkUsageDay[]; live: boolean; cutoff: string };

function Comparison({ day, imported, live, cutoff }: Props) {
  const date = previousDate(day.date);
  const [result, setResult] = useState<{day: SparkUsageDay; cutoff: string} | null>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (imported) return;
    const controller = new AbortController();
    const endpoint = live ? "/api/live/report" : "/api/demo/report";
    async function load() {
      try {
        const response = await fetch(endpoint + "?date=" + date, {signal: controller.signal, cache: "no-store"});
        if (response.status === 404 && !live) return setResult(null);
        if (!response.ok) throw new Error();
        const data = await response.json();
        const report = live ? data.report : data;
        if (!report) return setResult(null);
        if (report.date !== date || report.source !== (live ? "live" : "synthetic")) throw new Error();
        setResult({day: report.ticketScans, cutoff: report.ticketCutoff ?? "16:00"});
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [date, live, imported]);

  const prior = imported ? imported.find(d => d.date === date) : result?.day;
  if (failed) return <p role="alert">We couldn’t load the previous day’s report. Close the comparison and open it again to try once more</p>;
  if (!imported && result === undefined) return <p role="status">Loading previous day…</p>;
  if (!prior) return <p role="status">We couldn’t find a report for {date} here</p>;
  if (result && result.cutoff < cutoff) return <p role="status">The previous day’s report only goes up to {result.cutoff}, so we can’t compare the same hours</p>;
  const a = ticketValue(day, cutoff);
  const b = ticketValue(prior, cutoff);
  if (!a.counted || !b.counted || a.recorded !== b.recorded) {
    return <p role="status">We can only compare days when both use estimates or both have recorded prices</p>;
  }
  const difference = a.cents - b.cents;
  return <div className="value-compare" role="status">
    <p>{imported ? "We used everything in your file, so either day could be missing some hours" : "Both days from 09:00 to " + cutoff + " Calgary time"}</p>
    {[{date: day.date, value:a}, {date, value:b}].map(({date, value}) =>
      <div key={date}>
        <time dateTime={date}>{shortDate(date)}</time>
        <span><i style={{width: value.cents / Math.max(1, a.cents, b.cents) * 100 + "%"}} /></span>
        <strong>{money(value.cents)}</strong>
      </div>)}
    <strong>{difference === 0 ? "No change" : money(Math.abs(difference)) + (difference > 0 ? " more" : " less")}
      {b.cents > 0 && difference !== 0 && " (" + (Math.abs(difference) / b.cents * 100).toFixed(1) + "%)"}</strong>
  </div>;
}

export default function TicketValue(props: Props) {
  const {day, imported, cutoff} = props;
  const [open, setOpen] = useState(false);
  const [compare, setCompare] = useState(false);
  const value = ticketValue(day, cutoff);
  return <section className="feature-panel ticket-value">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
      {open ? "Hide" : "Show"} scanned ticket value <span aria-hidden="true">{open ? "−" : "+"}</span>
    </button>
    {open && <div className="value-content">
      <div>
        <h2>{value.recorded ? "Recorded ticket value" : "Estimated admission value"} · CAD</h2>
        <strong className="value-total">{value.counted ? money(value.cents) : "—"}</strong>
        <p>{value.counted.toLocaleString("en-CA")} of {value.total.toLocaleString("en-CA")} scans priced · {imported ? "From your file" : "Through " + cutoff}</p>
      </div>
      {value.counted > 0 && <ul>
        {value.lines.map(line => <li key={line.label}>
          <span>{line.recorded ? groupName(line.label) : line.label} <small>{line.scans} {line.recorded ? "scans" : "× " + money(fares[line.label as keyof typeof fares])}</small></span>
          <strong>{money(line.cents)}</strong>
        </li>)}
      </ul>}
      <p>{value.recorded ? "This is the net value of the tickets scanned that day. People may have paid for them earlier." :
        <>We estimated this using <a href="https://www.sparkscience.ca/plan-your-visit/admission" target="_blank" rel="noreferrer">Spark’s public ticket prices</a> and the <a href="https://www.sparkscience.ca/fair-entry-program" target="_blank" rel="noreferrer">Fair Entry discount</a>. We only counted paid tickets we could match to a price, so memberships, Connections and other groups are left out. Scans don’t tell us what people actually paid.</>}</p>
      <button className="compare-button" type="button" aria-expanded={compare} onClick={() => setCompare(!compare)}>
        {compare ? "Hide comparison" : "Compare with previous day"}
      </button>
      {compare && <Comparison {...props}/>}
    </div>}
  </section>;
}
