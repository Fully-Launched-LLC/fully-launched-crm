"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isPayDate, payWeekday } from "@/lib/timeclock";
import { CADENCE_LABELS, type PayoutCadence, type PayoutSettings } from "@/lib/payouts";

// Settings > Deal Desk > Payouts: the payout period cadence (migration 046,
// payout_settings; Admin update in RLS). The rates payouts use are the
// Rates above (deal_settings), one source of truth.
export default function PayoutSettingsForm({
  initial,
  memberId,
}: {
  initial: PayoutSettings;
  memberId: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [saved, setSaved] = useState(initial);
  const [cadence, setCadence] = useState<PayoutCadence>(initial.cadence);
  const [anchor, setAnchor] = useState(initial.biweekly_anchor);
  const [start, setStart] = useState(initial.commission_start_date);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty =
    cadence !== saved.cadence ||
    anchor !== saved.biweekly_anchor ||
    start !== saved.commission_start_date;

  async function save() {
    if (!isPayDate(anchor) || payWeekday(anchor) !== 0) {
      return setMsg({ ok: false, text: "The biweekly start must be a Monday." });
    }
    if (!isPayDate(start)) return setMsg({ ok: false, text: "Pick a commission start date." });
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase
      .from("payout_settings")
      .update({
        cadence,
        biweekly_anchor: anchor,
        commission_start_date: start,
        updated_by: memberId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", true)
      .select("cadence, biweekly_anchor, commission_start_date");
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    if (!data?.length) return setMsg({ ok: false, text: "Not saved: only Admins can change these settings." });
    setSaved(data[0] as PayoutSettings);
    setMsg({ ok: true, text: "Saved." });
  }

  return (
    <section className="rounded-lg border border-neutral-200 p-5">
      <h2 className="text-base font-semibold text-foreground">Payouts</h2>
      <p className="mt-1 text-sm text-neutral-500">
        Payouts use the project hourly rate (project hours), the management hourly rate (approved management
        hours) and the sales commission above. Internal hours pay $0 for now (rate undecided); sales time
        isn&apos;t paid hourly. Periods are Central time.
      </p>
      <div className="mt-4 space-y-4">
        <label className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="w-48 text-sm font-medium text-neutral-700">Pay period</span>
          <select
            value={cadence}
            onChange={(e) => setCadence(e.target.value as PayoutCadence)}
            className="rounded border border-neutral-300 px-2 py-1.5 text-sm"
          >
            {(Object.keys(CADENCE_LABELS) as PayoutCadence[]).map((c) => (
              <option key={c} value={c}>
                {CADENCE_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="w-48 text-sm font-medium text-neutral-700">Commission starts</span>
          <input
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className="w-40 rounded border border-neutral-300 px-2 py-1.5 text-sm"
          />
          <span className="w-full text-xs text-neutral-500 sm:ml-52">
            Client payments dated before this show as &quot;Before commission rule&quot; and earn no commission.
          </span>
        </label>
        {cadence === "biweekly" && (
          <label className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="w-48 text-sm font-medium text-neutral-700">Biweekly periods start</span>
            <input
              type="date"
              value={anchor}
              onChange={(e) => setAnchor(e.target.value)}
              className="w-40 rounded border border-neutral-300 px-2 py-1.5 text-sm"
            />
            <span className="w-full text-xs text-neutral-500 sm:ml-52">
              A Monday. Every period is 14 days counted from it.
            </span>
          </label>
        )}
      </div>
      <div className="mt-5 flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy || !dirty}
          className="rounded-md bg-accent px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {busy ? "Saving..." : "Save"}
        </button>
        {msg && <span className={`text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</span>}
      </div>
    </section>
  );
}
