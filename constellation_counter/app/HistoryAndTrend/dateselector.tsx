"use client";

function shiftDate(value: string, offset: number) {
  const date = new Date(value + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function SelectDate({ value, latest, onChange }: {
  value: string;
  latest: string;
  onChange: (date: string) => void;
}) {
  return (
    <div className="report-date">
      <div className="date-label">
        <label htmlFor="history-date">Report date · Calgary time</label>
        {value && latest && value !== latest && (
          <button type="button" onClick={() => onChange(latest)}>Latest day</button>
        )}
      </div>
      <div className="day-picker">
        <button type="button" aria-label="Previous day" disabled={!value || value <= "2000-01-01"}
          onClick={() => onChange(shiftDate(value, -1))}>‹</button>
        <input id="history-date" type="date" value={value} min="2000-01-01" max={latest || undefined}
          onChange={event => {
            if (event.target.value && event.target.validity.valid) onChange(event.target.value);
          }} />
        <button type="button" aria-label="Next day" disabled={!value || !latest || value >= latest}
          onClick={() => onChange(shiftDate(value, 1))}>›</button>
      </div>
    </div>
  );
}
