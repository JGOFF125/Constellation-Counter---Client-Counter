"use client";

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
    <div className="history-selector report-date">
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
