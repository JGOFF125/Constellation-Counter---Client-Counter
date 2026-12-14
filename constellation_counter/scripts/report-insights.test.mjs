import assert from "node:assert/strict";
import { test } from "node:test";
import { makeDemoReport } from "../lib/demo-data.ts";
import { ticketScansCsv } from "../lib/daily-report-csv.ts";
import { endTime, groupName, hourlyRows, mapSlots, peak, pieSlices, rankedGroups, share, ticketSelection, ticketTrend } from "../lib/report-insights.ts";
import { sparkUsageDay, summarizeSparkUsage } from "../lib/spark-usage-report.ts";

const demo = makeDemoReport("2026-12-03");
const day = demo.ticketScans;

test("sorts by the visible ticket name or count without changing the source", () => {
  const before = structuredClone(day);
  assert.equal(rankedGroups(day, "name")[0].group, "BIRTHDAY");
  const counts = rankedGroups(day, "most").map(row => row.scans);
  assert.deepEqual(counts, counts.toSorted((a, b) => b - a));
  assert.deepEqual(rankedGroups(day, "fewest").map(row => row.scans), counts.toReversed());
  assert.equal(groupName("__proto__"), "__proto__");
  assert.deepEqual(day, before);
});

test("pie totals preserve every reported scan and omit zero slices", () => {
  assert.equal(pieSlices(day).length, 5);
  assert.equal(pieSlices(day).reduce((n, row) => n + row.scans, 0), day.scans);
  assert.deepEqual(pieSlices(sparkUsageDay("2026-12-03", [], ["DOME"])), []);
  assert.equal(share(0, 0), "—");
  assert.equal(share(1, 2000), "<0.1%");
});

test("selected codes add up across intervals and only that group reaches the CSV", () => {
  const [sample] = summarizeSparkUsage([
    ["09:00", "MEMBERSHIP", 4], ["09:00", "MEMBERSHIP", 7], ["09:00", "ADM-PAID", 6],
    ["09:15", "DOME", 8], ["09:15", "MEMBERSHIP", 5],
  ].map(([time, ReportGroup, Qty]) => ({ ScanTime: "2026-11-29 " + time + ":00", ReportGroup, Qty })));
  const filtered = ticketSelection(sample, "MEMBERSHIP");
  assert.equal(filtered.scans, 16);
  assert.equal(share(filtered.scans, sample.scans), "53.3%");
  assert.deepEqual(ticketTrend(sample, "MEMBERSHIP").map(row => row.values[0]), [11, 5]);
  assert.deepEqual(ticketTrend(sample, "DOME").map(row => row.values[0]), [0, 8]);
  assert.doesNotMatch(ticketScansCsv(filtered, "Imported CSV"), /DOME|ADM-PAID/);
  assert.equal(ticketSelection(sample, "").scans, 30);
  assert.equal(ticketSelection(sample, "missing").scans, 0);
});

test("simulated hours sum crossings and take the last occupancy instead of summing it", () => {
  const hours = hourlyRows(demo.records);
  assert.equal(hours.length, 7);
  assert.equal(hours[0].occupancy, demo.records[3].occupancy);
  assert.equal(hours.reduce((n, r) => n + r.entrants, 0), demo.summary.entrants);
  assert.equal(hours.reduce((n, r) => n + r.exits, 0), demo.summary.exits);
  assert.equal(hourlyRows(demo.records.slice(0, 7)).length, 1);
  assert.equal(hourlyRows(demo.records.filter((_, i) => i !== 1)).length, 6);
  assert.equal(endTime(hours[6].time, 60), "16:00");
  assert.equal(peak([], row => row.entrants), undefined);
  assert.equal(peak([{ occupancy: null }], row => row.occupancy), undefined);
});

test("time maps distinguish a missing hour from an observed zero", () => {
  const first = { time: "09:00", values: [3, 1] };
  const last = { time: "11:00", values: [0, 0] };
  assert.deepEqual(mapSlots([first, last], 60), [
    { time: "09:00", row: first }, { time: "10:00", row: undefined }, { time: "11:00", row: last },
  ]);
  assert.equal(mapSlots(demo.records, 15).length, 28);
  assert.equal(mapSlots([], 15).length, 0);
  assert.equal(mapSlots([{ time: "23:45" }], 15).length, 1);
});
