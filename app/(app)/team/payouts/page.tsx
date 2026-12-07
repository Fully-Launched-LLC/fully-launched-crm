import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentTeamMember } from "@/lib/auth";
import { payDateOf } from "@/lib/timeclock";
import { computePayouts, payoutPeriodFor } from "@/lib/payouts";
import { loadPayoutInputs } from "@/lib/payoutsLoad";
import type { TeamMember } from "@/lib/types";
import TeamTabs from "@/components/team/TeamTabs";
import PayoutsTab from "@/components/team/PayoutsTab";
import PayoutPeriodNav from "@/components/team/PayoutPeriodNav";

export default async function PayoutsPage({
  searchParams,
}: {
  // ?from=YYYY-MM-DD: any date in the period to show (America/Chicago).
  searchParams: { from?: string };
}) {
  const teamMember = await getCurrentTeamMember();
  // Admin/Manager only: the tab is hidden for everyone else and this
  // redirect sends them to their own statement. The data gate is RLS on
  // transactions plus payout_commission_basis() (migration 046), which
  // returns only the caller's own rows to anyone else.
  const role = teamMember?.role;
  if (role !== "Admin" && role !== "Manager") redirect("/team/payouts/me");

  const supabase = createClient();
  const [inputs, { data: members }] = await Promise.all([
    loadPayoutInputs(supabase, searchParams.from),
    supabase.from("team_members").select("id, name").order("name"),
  ]);
  const model = computePayouts(inputs);
  const current = payoutPeriodFor(payDateOf(), inputs.settings);

  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold text-foreground">Team</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Payouts preview: approved hours and commission per person. Read-only, nothing is paid from here.
      </p>

      <TeamTabs showFinance />

      <div className="mt-6 space-y-4">
        <PayoutPeriodNav
          basePath="/team/payouts"
          period={inputs.period}
          settings={inputs.settings}
          isCurrent={current.from === inputs.period.from}
        />
        {inputs.error && (
          <p className="text-sm text-red-600" role="alert">
            {inputs.error}
          </p>
        )}
        <PayoutsTab
          model={model}
          period={inputs.period}
          members={(members ?? []) as Pick<TeamMember, "id" | "name">[]}
          isAdmin={role === "Admin"}
        />
      </div>
    </div>
  );
}
