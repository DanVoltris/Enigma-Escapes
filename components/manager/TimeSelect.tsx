"use client";

import SingleSelect from "@/components/SingleSelect";
import { formatTime } from "@/lib/format";

// Times of day at 15-minute steps, formatted 12-hour. Built once.
const OPTIONS = (() => {
  const out: { value: string; label: string }[] = [];
  for (let m = 0; m < 24 * 60; m += 15) {
    const v = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    out.push({ value: v, label: formatTime(v) });
  }
  return out;
})();

// Picked, never typed — also what replaces a typed time box anywhere Safari
// (every iPad) is in use: it builds a typed time a keystroke at a time and a
// re-render between keystrokes wiped the minutes, so 7:15 went in as 7:00.
export default function TimeSelect({
  value,
  onChange,
  ariaLabel,
  blankLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  ariaLabel: string;
  // Offer "no time" ("" as the value) with this wording, for an optional time.
  blankLabel?: string;
}) {
  // A time saved off the 15-minute steps stays choosable rather than vanishing.
  const extra = value && !OPTIONS.some((o) => o.value === value) ? [{ value, label: formatTime(value) }] : [];
  const options = [
    ...(blankLabel ? [{ value: "", label: blankLabel }] : []),
    ...[...OPTIONS, ...extra].sort((a, b) => a.value.localeCompare(b.value)),
  ];
  return <SingleSelect ariaLabel={ariaLabel} value={value} options={options} onChange={onChange} />;
}
