"use client";

import { ENTRY_TYPES, ENTRY_TYPE_LABELS } from "@/lib/timeclock";
import type { TimeEntryType } from "@/lib/types";

// Entry type buttons, for ClockInForm and AddMissedTimeDialog.
export default function EntryTypePicker({
  value,
  onChange,
}: {
  value: TimeEntryType;
  onChange: (type: TimeEntryType) => void;
}) {
  return (
    <div>
      <p className="text-xs font-medium text-neutral-500">Type</p>
      <div className="mt-1 grid grid-cols-2 gap-1">
        {ENTRY_TYPES.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onChange(t)}
            aria-pressed={value === t}
            className={`rounded-md border px-2 py-1.5 text-sm font-medium ${
              value === t
                ? "border-accent bg-accent text-accent-foreground"
                : "border-neutral-300 text-neutral-700 hover:bg-neutral-50"
            }`}
          >
            {ENTRY_TYPE_LABELS[t]}
          </button>
        ))}
      </div>
      {value === "management" && (
        <p className="mt-1 text-xs text-neutral-500">
          Management time counts toward pay once an Admin approves it.
        </p>
      )}
    </div>
  );
}
