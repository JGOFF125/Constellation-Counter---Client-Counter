"use client";

// Dejo escoger hasta el último día completo
export function SelectDate({
  value,
  latest,
  onChange,
}: {
  value: string;
  latest: string;
  onChange: (date: string) => void;
}) {
  return (
    <div className="report-date">
      <label htmlFor="history-date">Report date · Calgary time</label>
      <input
        id="history-date"
        type="date"
        value={value}
        max={latest || undefined}
        onChange={(event) => {
          if (event.target.value && event.target.validity.valid) onChange(event.target.value);
        }}
      />
    </div>
  );
}
