import type { SparkUsageDay } from "@/lib/spark-usage-report";
import FeaturePanel from "./FeaturePanel";

const groupNames: Readonly<Record<string, string>> = {
  "ADM-PAID": "Paid admissions",
  "ADM-COMP": "Complimentary admissions",
  MEMBERSHIP: "Memberships",
  SCHOOL: "School",
  DOME: "Dome",
  CONNECTIONS: "Connections",
  BIRTHDAY: "Birthday",
  GROUP: "Group",
  CAMP: "Camp",
  FACILITY: "Facility",
  SPONSOR: "Sponsor",
};

// Si llega una categoría nueva muestro su código
function groupName(group: string) {
  return Object.hasOwn(groupNames, group) ? groupNames[group] : group;
}

const formatCount = (count: number) => count.toLocaleString("en-CA");

// Activo el detalle de 15 minutos en la vista de boletos
export default function TicketScanReport({ day, breakdown = false }: { day: SparkUsageDay; breakdown?: boolean }) {
  const sortedGroups = day.groups.toSorted((a, b) => b.scans - a.scans || a.group.localeCompare(b.group, "en-CA"));
  return (
    <FeaturePanel
      eyebrow="Admissions"
      title="Ticket scans by category"
      description={`${formatCount(day.scans)} scans across ${day.groups.length} report groups`}
    >
      <table className="report-table" aria-label="Daily scans by report group">
        <thead><tr><th scope="col">Report group</th><th scope="col" aria-sort="descending">Scans</th></tr></thead>
        <tbody>
          {sortedGroups.map(({ group, scans }) => (
            <tr key={group}><th scope="row">{groupName(group)}</th><td>{formatCount(scans)}</td></tr>
          ))}
        </tbody>
      </table>
      {breakdown && <details className="spark-export-intervals">
        <summary>15-minute breakdown</summary>
        <table className="report-table report-table--scan-intervals" aria-label="15-minute scans by report group">
          <thead><tr><th scope="col">Interval starts</th><th scope="col">Report group</th><th scope="col">Scans</th></tr></thead>
          <tbody>
            {day.intervals.length === 0 && <tr><td colSpan={3}>No scans in the reported intervals</td></tr>}
            {day.intervals.flatMap(({ time, groups }) => groups.map(({ group, scans }) => (
              <tr key={`${time}:${group}`}>
                <th scope="row"><time dateTime={time}>{time}</time></th>
                <td>{groupName(group)}</td>
                <td>{formatCount(scans)}</td>
              </tr>
            )))}
          </tbody>
        </table>
      </details>}
    </FeaturePanel>
  );
}
