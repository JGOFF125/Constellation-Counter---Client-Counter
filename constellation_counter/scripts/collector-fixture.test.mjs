import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { liveReport } from "../lib/live-report.ts";
import { attendanceCsv, ticketScansCsv } from "../lib/daily-report-csv.ts";

// La prueba usa el JSON que generó el colector con respuestas ficticias
test("the Windows collector payload reaches the report and both Excel exports", () => {
  assert.ok(process.env.SPARK_TEST_FIXTURE, "Run spark-collector.test.ps1 first");
  const payload = JSON.parse(readFileSync(process.env.SPARK_TEST_FIXTURE, "utf8"));
  const report = liveReport(payload, "2026-01-15", new Date("2026-01-15T19:20:00Z"));
  assert.equal(report.source, "live");
  assert.equal(report.intervalMinutes, 60);
  assert.equal(report.incompleteAttendance, true);
  assert.deepEqual(report.records.map(({ time, entrants, exits, occupancy }) => [time, entrants, exits, occupancy]),
    [["09:00", 20, 5, 19], ["11:00", 0, 0, null]]);
  assert.equal(report.summary.estimatedOccupancy, null);
  assert.equal(report.ticketScans.scans, 20);
  assert.equal(report.ticketCutoff, "12:00");
  assert.equal(report.ticketScans.intervals.at(-1).values[0].cents, 12 * 3395);
  assert.deepEqual(Object.fromEntries(report.ticketScans.groups.map(({ group, scans }) => [group, scans])),
    { "ADM-PAID": 15, MEMBERSHIP: 5 });
  assert.match(attendanceCsv(report), /"09:00".*,20,5,19,"Spark live",60/);
  assert.match(ticketScansCsv(report.ticketScans, "Spark live"), /"ADM-PAID",12,"Spark live"/);
});
