import { sparkUsageDay, summarizeSparkUsage, type SparkUsageRow } from "./spark-usage-report.ts";

const groupRates = [
  { group: "ADM-PAID", weekday: 20, weekend: 32, peak: 11.5 },
  { group: "ADM-COMP", weekday: 2, weekend: 3, peak: 11.5 },
  { group: "MEMBERSHIP", weekday: 12, weekend: 25, peak: 12 },
  { group: "SCHOOL", weekday: 52, weekend: 0, peak: 10 },
  { group: "DOME", weekday: 12, weekend: 18, peak: 13 },
  { group: "CONNECTIONS", weekday: 3, weekend: 4, peak: 11 },
  { group: "BIRTHDAY", weekday: 1, weekend: 10, peak: 13 },
  { group: "GROUP", weekday: 4, weekend: 3, peak: 10.5 },
  { group: "CAMP", weekday: 4, weekend: 0, peak: 9.5 },
  { group: "FACILITY", weekday: 2, weekend: 2, peak: 12.5 },
  { group: "SPONSOR", weekday: 1, weekend: 1, peak: 12 },
] as const;

export function makeDemoTicketScans(date: string, readings: readonly { time: string }[]) {
  const day = new Date(date + "T00:00:00Z").getUTCDay();
  const weekend = day === 0 || day === 6;
  // Uso la fecha para repetir los mismos escaneos
  let seed = Number(date.replaceAll("-", ""));

  const rows = readings.flatMap(({ time }) => {
    const [hours, minutes] = time.split(":").map(Number);
    const clock = hours + minutes / 60;

    return groupRates.flatMap((rate, index): SparkUsageRow[] => {
      seed = (seed * 48271) % 2147483647;
      const jitter = 0.7 + (seed / 2147483647) * 0.6;
      const width = rate.group === "SCHOOL" || rate.group === "CAMP" ? 0.55 : 1.65;
      const shape = Math.exp(-(((clock - rate.peak) / width) ** 2) / 2);
      const qty = Math.round((weekend ? rate.weekend : rate.weekday) * shape * jitter);

      // I use fake access codes and a separate scan pattern from the door counter
      if (rate.group === "ADM-PAID") {
        // Split the same scans between four sample fares without changing the daily count
        const names = ["ADMISSION ADULT", "ADMISSION CHILD", "TIMED ADMISSION STUDENT PREPAID", "TIMED ADMISSION SENIOR PREPAID"];
        const shares = [0, 0.5, 0.8, 0.9, 1];
        return names.map((name, i) => ({
          ScanTime: date + " " + time + ":00", AccessCode: 9100 + i, AccessCodeName: name,
          ReportGroup: rate.group, Qty: Math.round(qty * shares[i+1]) - Math.round(qty * shares[i]),
        })).filter(row => row.Qty > 0);
      }
      return qty === 0 ? [] : [{
        ScanTime: date + " " + time + ":00",
        AccessCode: 9000 + index,
        AccessCodeName: rate.group,
        ReportGroup: rate.group,
        Qty: qty,
      }];
    });
  });

  const intervals = summarizeSparkUsage(rows)[0]?.intervals ?? [];
  return sparkUsageDay(date, intervals, groupRates.map(({ group }) => group));
}
