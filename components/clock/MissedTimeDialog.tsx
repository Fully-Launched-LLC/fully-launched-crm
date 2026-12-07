"use client";

import AddMissedTimeDialog from "@/components/clock/AddMissedTimeDialog";
import type { TimeClock } from "@/components/clock/useTimeClock";

// The clock's "Add missed time" dialog (clock.openMissedTime). Rendered once
// per clock state, in TopNav and ClockPanel, like ClockOutDialog. Saving
// refreshes today's total.
export default function MissedTimeDialog({
  clock,
  isAdmin,
}: {
  clock: TimeClock;
  isAdmin: boolean;
}) {
  if (!clock.missedOpen || !clock.memberId) return null;
  return (
    <AddMissedTimeDialog
      currentMemberId={clock.memberId}
      isAdmin={isAdmin}
      onClose={clock.closeMissedTime}
      onSaved={() => {
        clock.closeMissedTime();
        clock.refresh();
      }}
    />
  );
}
