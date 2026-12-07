import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { payDayRange } from "@/lib/timeclock";
import {
  parsePayoutPeriod,
  settingsFrom,
  type CommissionBasisRow,
  type PayoutPeriod,
  type PayoutRates,
  type PayoutSettings,
  type PayoutTimeEntry,
} from "@/lib/payouts";

export type PayoutInputs = {
  settings: PayoutSettings;
  period: PayoutPeriod;
  rates: PayoutRates;
  entries: PayoutTimeEntry[];
  basis: CommissionBasisRow[];
  // payout_settings.commission_start_date, for computePayouts.
  commissionStart: string;
  error: string | null;
};

// Everything a payout statement needs for the period containing ?from=,
// read as the signed-in user (RLS applies). onlyMemberId limits time
// entries and commission rows to one person (the "my statement" page);
// payout_commission_basis() already returns only the caller's rows to
// anyone who isn't Admin/Manager.
export async function loadPayoutInputs(
  supabase: SupabaseClient,
  from: unknown,
  onlyMemberId?: string
): Promise<PayoutInputs> {
  const [settingsRes, ratesRes] = await Promise.all([
    supabase.from("payout_settings").select("cadence, biweekly_anchor, commission_start_date").maybeSingle(),
    supabase
      .from("deal_settings")
      .select("project_hourly_rate, management_hourly_rate, commission_pct")
      .eq("id", true)
      .maybeSingle(),
  ]);
  const settings = settingsFrom(settingsRes.data as Partial<PayoutSettings> | null);
  const period = parsePayoutPeriod(from, settings);
  const r = ratesRes.data as
    | { project_hourly_rate: number | null; management_hourly_rate: number; commission_pct: number }
    | null;
  const rates: PayoutRates = {
    projectHourly: r?.project_hourly_rate == null ? null : Number(r.project_hourly_rate),
    managementHourly: Number(r?.management_hourly_rate ?? 0),
    commissionPct: Number(r?.commission_pct ?? 0),
  };

  const { start, end } = payDayRange(period.from, period.to);
  // Sales time isn't on payout statements (commission-only).
  let entriesQuery = supabase
    .from("time_entries_net")
    .select("id, user_id, entry_type, clock_in, clock_out, net_minutes, counts_toward_pay, needs_approval, manual")
    .gte("clock_in", start.toISOString())
    .lt("clock_in", end.toISOString())
    .neq("entry_type", "sales");
  if (onlyMemberId) entriesQuery = entriesQuery.eq("user_id", onlyMemberId);

  const [entriesRes, basisRes] = await Promise.all([
    entriesQuery,
    supabase.rpc("payout_commission_basis", { p_from: period.from, p_to: period.to }),
  ]);

  let basis = (basisRes.data ?? []) as CommissionBasisRow[];
  if (onlyMemberId) basis = basis.filter((b) => b.credited_to === onlyMemberId);

  const firstError =
    settingsRes.error ?? ratesRes.error ?? entriesRes.error ?? basisRes.error ?? null;
  return {
    settings,
    period,
    rates,
    entries: (entriesRes.data ?? []) as PayoutTimeEntry[],
    basis,
    commissionStart: settings.commission_start_date,
    error: firstError ? firstError.message : !ratesRes.data ? "Rates not found (deal_settings)." : null,
  };
}
