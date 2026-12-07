"use client";

import { useState } from "react";
import type { TimeEntryType } from "@/lib/types";
import type { ClockProject } from "@/components/clock/useTimeClock";
import ProjectPicker from "@/components/clock/ProjectPicker";
import EntryTypePicker from "@/components/clock/EntryTypePicker";

// Entry type + optional project, then Clock in. Used in the nav popover and
// on /clock, so it's sized to fit a ~320px wide window.
export default function ClockInForm({
  busy,
  onClockIn,
}: {
  busy: boolean;
  onClockIn: (type: TimeEntryType, projectId: string | null) => void;
}) {
  const [type, setType] = useState<TimeEntryType>("project");
  const [project, setProject] = useState<ClockProject | null>(null);

  return (
    <div className="space-y-3">
      <EntryTypePicker value={type} onChange={setType} />

      <ProjectPicker value={project} onChange={setProject} />

      <button
        type="button"
        disabled={busy}
        onClick={() => onClockIn(type, project?.id ?? null)}
        className="w-full rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground disabled:opacity-60"
      >
        {busy ? "Clocking in..." : "Clock in"}
      </button>
    </div>
  );
}
