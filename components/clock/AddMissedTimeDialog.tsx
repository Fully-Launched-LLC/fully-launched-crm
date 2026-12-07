"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  ACCOMPLISHED_MIN_CHARS,
  MANUAL_MAX_DAYS_BACK,
  MANUAL_MAX_HOURS,
  checkManualEntry,
  formatMinutes,
  manualEarliestDate,
  manualRange,
  payDateOf,
} from "@/lib/timeclock";
import { activeMembers } from "@/lib/team";
import type { TeamMember, TimeEntryType } from "@/lib/types";
import type { ClockProject } from "@/components/clock/useTimeClock";
import EntryTypePicker from "@/components/clock/EntryTypePicker";
import ProjectPicker from "@/components/clock/ProjectPicker";

type Member = Pick<TeamMember, "id" | "name" | "archived_at">;

// "Add missed time" (forgot to clock in). Saves through
// add_manual_time_entry() (migration 045), which enforces every rule and
// answers in plain words (overlap, too long, too old). Date and times are
// Central (America/Chicago), the pay timezone, for every viewer. Admins pick
// the person and their entries are approved on save; everyone else adds for
// themselves and an Admin approves it. Opened from /clock, the nav clock menu
// and Team > Timesheets; sized for the ~320x420 /clock window (scrolls).
export default function AddMissedTimeDialog({
  currentMemberId,
  isAdmin,
  onClose,
  onSaved,
}: {
  currentMemberId: string;
  isAdmin: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const today = payDateOf();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [personId, setPersonId] = useState(currentMemberId);
  const [date, setDate] = useState(today);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [type, setType] = useState<TimeEntryType>("project");
  const [project, setProject] = useState<ClockProject | null>(null);
  const [accomplished, setAccomplished] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    supabase
      .from("team_members")
      .select("id, name, archived_at")
      .order("name")
      .then(({ data }) => {
        if (!cancelled) setMembers(activeMembers((data ?? []) as Member[]));
      });
    return () => {
      cancelled = true;
    };
  }, [supabase, isAdmin]);

  const check = checkManualEntry({ date, start, end, accomplished, reason }, { isAdmin });
  // Live length once both times are in and in order.
  const range = manualRange(date, start, end);
  const preview = range && range.minutes > 0 ? formatMinutes(range.minutes) : null;

  async function save() {
    if (!check.ok) return setError(check.error);
    setSaving(true);
    setError(null);
    const { error } = await supabase.rpc("add_manual_time_entry", {
      p_user_id: isAdmin ? personId : currentMemberId,
      p_entry_type: type,
      p_project_id: project?.id ?? null,
      p_clock_in: check.clockIn.toISOString(),
      p_clock_out: check.clockOut.toISOString(),
      p_accomplished: accomplished.trim(),
      p_reason: reason.trim(),
    });
    setSaving(false);
    if (error) return setError(error.message);
    onSaved();
  }

  const inputClass =
    "mt-1 w-full rounded-md border border-neutral-300 px-2 py-1.5 text-sm text-foreground focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent";
  const labelClass = "block text-xs font-medium text-neutral-500";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="missed-time-title"
        className="max-h-full w-full max-w-sm space-y-3 overflow-y-auto rounded-lg bg-white p-4 shadow-xl"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !saving) onClose();
        }}
      >
        <div>
          <h2 id="missed-time-title" className="text-sm font-semibold text-foreground">
            Add missed time
          </h2>
          <p className="text-xs text-neutral-500">
            {isAdmin
              ? "Forgot to clock in. Added by an Admin, so it counts toward pay right away."
              : "Forgot to clock in. It counts toward pay once an Admin approves it."}
          </p>
        </div>

        {isAdmin && (
          <label className={labelClass}>
            Person
            <select
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
              className={inputClass}
            >
              {(members ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
              {!members && <option value={personId}>Loading...</option>}
            </select>
          </label>
        )}

        <label className={labelClass}>
          Date (Central time)
          <input
            type="date"
            value={date}
            min={isAdmin ? undefined : manualEarliestDate(today)}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            className={inputClass}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className={labelClass}>
            Start (Central)
            <input
              type="time"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            End (Central)
            <input
              type="time"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              className={inputClass}
            />
          </label>
        </div>
        <p className="text-xs text-neutral-500">
          {preview ? `${preview}. ` : ""}Up to {MANUAL_MAX_HOURS} hours, in the past
          {isAdmin ? "" : `, within the last ${MANUAL_MAX_DAYS_BACK} days`}.
        </p>

        <EntryTypePicker value={type} onChange={setType} />
        <ProjectPicker value={project} onChange={setProject} />

        <label className={labelClass}>
          What you accomplished
          <textarea
            value={accomplished}
            onChange={(e) => setAccomplished(e.target.value)}
            rows={3}
            placeholder={`At least ${ACCOMPLISHED_MIN_CHARS} characters`}
            className={inputClass}
          />
        </label>
        <label className={labelClass}>
          Reason (shown to the team)
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Forgot to clock in"
            className={inputClass}
          />
        </label>

        {error && (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground disabled:opacity-50"
          >
            {saving ? "Saving..." : "Add time"}
          </button>
        </div>
      </div>
    </div>
  );
}
