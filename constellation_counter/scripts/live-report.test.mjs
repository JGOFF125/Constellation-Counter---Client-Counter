import assert from "node:assert/strict";
import { test } from "node:test";
import { attendanceCsv, ticketScansCsv } from "../lib/daily-report-csv.ts";
import { makeDemoReport } from "../lib/demo-data.ts";
import { liveDate, liveReport } from "../lib/live-report.ts";

const date = "2026-07-08";
const now = new Date("2026-07-08T15:35:00Z");
const snapshot = {
  schemaVersion: 1,
  date,
  collectedAt: "2026-07-08T15:32:00Z",
  openingOccupancy: 4,
  traffic: [
    { time: "09:15", entrants: 4, exits: 2 },
    { time: "09:00", entrants: 8, exits: 1 },
  ],
  ticketRows: [
    { ScanTime: date + " 09:00:00", ReportGroup: "Membership", Qty: 5 },
    { ScanTime: date + " 09:15:00", ReportGroup: "Paid", Qty: 6 },
  ],
};

test("shows the current Calgary day and uses observed counts", () => {
  assert.equal(liveDate(new Date("2026-07-09T02:00:00Z")), date);
  const report = liveReport(snapshot, date, now);
  assert.deepEqual(report.records.map((row) => [row.time, row.occupancy]), [["09:00", 11], ["09:15", 13]]);
  assert.equal(report.records[0].startsAt, "2026-07-08T15:00:00.000Z");
  assert.equal(report.ticketScans.scans, 11);
  assert.equal(report.summary.entrants, 12);
  assert.equal(report.summary.exits, 3);
  assert.equal(report.delayed, false);
});

test("keeps missing occupancy and stale or incomplete data visible", () => {
  const report = liveReport({
    ...snapshot, openingOccupancy: undefined, traffic: [snapshot.traffic[0]],
  }, date, new Date("2026-07-08T16:00:00Z"));
  assert.equal(report.summary.estimatedOccupancy, null);
  assert.equal(report.delayed, true);
  assert.equal(report.incompleteAttendance, true);
});

test("rejects duplicates and readings outside completed opening hours", () => {
  assert.throws(() => liveReport({ ...snapshot, traffic: [snapshot.traffic[0], snapshot.traffic[0]] }, date, now));
  for (const time of ["08:45", "09:30", "16:00"]) {
    assert.throws(() => liveReport({ ...snapshot, traffic: [{ time, entrants: 0, exits: 0 }] }, date, now));
  }
  assert.throws(() => liveReport({ ...snapshot, date: "2026-07-07" }, date, now));
});

test("reports the final interval without waiting for another day", () => {
  const winter = "2026-01-15";
  const final = liveReport({
    ...snapshot, date: winter, collectedAt: "2026-01-15T23:05:00Z", ticketRows: [],
    traffic: [{ time: "15:45", entrants: 1, exits: 2 }],
  }, winter, new Date("2026-01-15T23:10:00Z"));
  assert.equal(final.records[0].startsAt, "2026-01-15T22:45:00.000Z");
  assert.equal(final.summary.estimatedOccupancy, null);
});


test("exports simulated and live data separately for Excel", () => {
  const demo = makeDemoReport(date);
  const live = liveReport(snapshot, date, now);
  const liveAttendance = attendanceCsv(live);
  assert.match(liveAttendance, /"09:00".*,8,1,11,"Spark live"/);
  assert.match(liveAttendance, /"09:15".*,4,2,13,"Spark live"/);
  assert.match(liveAttendance, /\r\n$/);
  assert.match(attendanceCsv(demo), /"Demo"/);
  assert.match(ticketScansCsv(live.ticketScans, "Spark live"), /"Membership",5,"Spark live"/);
  assert.match(ticketScansCsv(demo.ticketScans, "Demo"), /"Demo"/);
});

test("uses hourly Traf-Sys readings alongside quarter-hour ticket scans", () => {
  const hourly = {
    ...snapshot,
    openingOccupancy: 4,
    collectedAt: "2026-07-08T16:15:00Z",
    trafficIntervalMinutes: 60,
    traffic: [{ time: "09:00", entrants: 19, exits: 5 }],
  };
  const report = liveReport(hourly, date, new Date("2026-07-08T16:16:00Z"));
  assert.equal(report.intervalMinutes, 60);
  assert.equal(report.summary.estimatedOccupancy, 18);
  assert.equal(report.ticketScans.scans, 11);
  assert.equal(report.incompleteAttendance, false);
  assert.match(attendanceCsv(report), /"Spark live",60\r\n/);
  assert.throws(() => liveReport({ ...hourly, traffic: [{ time: "09:15", entrants: 4, exits: 1 }] }, date, new Date("2026-07-08T16:16:00Z")));
  assert.throws(() => liveReport({ ...hourly, collectedAt: snapshot.collectedAt }, date, now));
  assert.throws(() => liveReport({ ...snapshot, trafficIntervalMinutes: 30 }, date, now));
});

test("keeps hourly gaps and missing opening occupancy visible", () => {
  const report = liveReport({
    ...snapshot,
    collectedAt: "2026-07-08T18:20:00Z",
    trafficIntervalMinutes: 60,
    traffic: [{ time: "09:00", entrants: 10, exits: 3 }, { time: "11:00", entrants: 20, exits: 5 }],
  }, date, new Date("2026-07-08T18:20:00Z"));
  assert.equal(report.incompleteAttendance, true);
  assert.equal(report.records[0].occupancy, 11);
  assert.equal(report.records[1].occupancy, null);
  assert.equal(report.summary.estimatedOccupancy, null);
});
