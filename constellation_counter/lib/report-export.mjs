function object(value, fields, label) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some((key) => !fields.includes(key))) {
    throw new Error("Invalid " + label);
  }
}

function count(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000;
}

function clockMinute(time) {
  if (typeof time !== "string" || !/^(?:[01]\d|2[0-3]):(?:00|15|30|45)$/.test(time)) {
    throw new Error("Expected a quarter-hour local time");
  }
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

const localDateTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Edmonton",
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function parseDemoExport(json) {
  const input = JSON.parse(json);
  // Solo acepto archivos de la demo con el formato esperado
  object(input, ["version", "kind", "days"], "export envelope");
  if (input.version !== 1 || input.kind !== "synthetic-demo" ||
      !Array.isArray(input.days) || input.days.length < 1 || input.days.length > 366) {
    throw new Error("Expected a version 1 synthetic demo export with 1 to 366 days");
  }

  const reports = new Map();
  for (const day of input.days) {
    object(day, ["date", "readings", "tickets"], "daily report");
    const midnight = new Date(day.date + "T00:00:00Z");
    if (typeof day.date !== "string" || !/^20\d\d-\d\d-\d\d$/.test(day.date) ||
        !Number.isFinite(+midnight) || midnight.toISOString().slice(0, 10) !== day.date ||
        reports.has(day.date) || !Array.isArray(day.readings) ||
        day.readings.length < 1 || day.readings.length > 96) {
      throw new Error("Invalid or duplicate date or invalid interval count");
    }

    let entrants = 0;
    let exits = 0;
    let lastMinute;
    let lastTimestamp;
    // Compruebo que cada lectura caiga en su cuarto de hora
    const records = day.readings.map((row) => {
      object(row, ["time", "startsAt", "entrants", "exits"], "sensor reading");
      const minute = clockMinute(row.time);
      const timestamp = new Date(row.startsAt);
      const parts = Object.fromEntries(localDateTime.formatToParts(
        Number.isFinite(+timestamp) ? timestamp : midnight,
      ).map(({ type, value }) => [type, value]));
      if (typeof row.startsAt !== "string" || !Number.isFinite(+timestamp) ||
          row.startsAt !== timestamp.toISOString() || +timestamp % 900000 !== 0 ||
          `${parts.year}-${parts.month}-${parts.day}` !== day.date ||
          `${parts.hour}:${parts.minute}` !== row.time ||
          (lastMinute !== undefined && (minute !== lastMinute + 15 || +timestamp !== lastTimestamp + 900000)) ||
          !count(row.entrants) || !count(row.exits)) {
        throw new Error("Expected consecutive Calgary quarter hours and valid counts");
      }
      entrants += row.entrants;
      exits += row.exits;
      // Freno el reporte si el conteo se va a negativo
      if (exits > entrants) throw new Error("Occupancy cannot go below zero");
      lastMinute = minute;
      lastTimestamp = +timestamp;
      return { time: row.time, startsAt: row.startsAt, entrants: row.entrants, exits: row.exits, occupancy: entrants - exits };
    });

    object(day.tickets, ["admissionScans", "byType"], "ticket summary");
    const { admissionScans, byType } = day.tickets;
    if (!count(admissionScans) || !Array.isArray(byType) || byType.length > 100) {
      throw new Error("Invalid ticket summary");
    }
    // Llevo la cuenta de categorías para evitar duplicados
    const categories = new Set();
    const sales = byType.map((item) => {
      object(item, ["type", "sold"], "ticket category");
      if (typeof item.type !== "string" || !item.type.trim() || item.type.length > 80 ||
          !count(item.sold) || categories.has(item.type.trim().toLowerCase())) {
        throw new Error("Invalid or duplicate ticket category");
      }
      categories.add(item.type.trim().toLowerCase());
      return { type: item.type.trim(), sold: item.sold };
    });
    reports.set(day.date, {
      schemaVersion: 1,
      source: "synthetic",
      date: day.date,
      timeZone: "America/Edmonton",
      intervalMinutes: 15,
      sensor: { siteCode: "DEMO-SPARK", location: "Main entrance" },
      summary: {
        entrants,
        exits,
        peakOccupancy: Math.max(...records.map((row) => row.occupancy)),
        estimatedOccupancyAtClose: entrants - exits,
      },
      tickets: { admissionScans, byType: sales, sold: sales.reduce((sum, item) => sum + item.sold, 0) },
      records,
    });
  }
  return reports;
}
