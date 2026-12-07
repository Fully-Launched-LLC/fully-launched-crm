import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getCurrentTeamMember } from "@/lib/auth";
import { payDateOf } from "@/lib/timeclock";
import { computePayouts, emptyStatement, payoutPeriodFor } from "@/lib/payouts";
import { loadPayoutInputs } from "@/lib/payoutsLoad";
import TeamTabs from "@/components/team/TeamTabs";
import PayoutStatement from "@/components/team/PayoutStatement";
import PayoutPeriodNav from "@/components/team/PayoutPeriodNav";

// Everyone's own payout statement (read-only). Only the signed-in person's
// time and commission: time entries are filtered to them, and
// payout_commission_basis() returns only their rows unless they're
// Admin/Manager (then the loader filters to them too).
export default async function MyPayoutPage({
  searchParams,
}: {
  searchParams: { from?: string };
}) {
  const teamMember = await getCurrentTeamMember();
  if (!teamMember) redirect("/team");
  const canSeeAll = teamMember.role === "Admin" || teamMember.role === "Manager";

  const supabase = createClient();
  const inputs = await loadPayoutInputs(supabase, searchParams.from, teamMember.id);
  const model = computePayouts(inputs);
  const mine =
    model.statements.find((s) => s.memberId === teamMember.id) ?? emptyStatement(teamMember.id);
  const current = payoutPeriodFor(payDateOf(), inputs.settings);

  return (
    <div className="p-8">
      <h1 className="text-2xl font-semibold text-foreground">Team</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Your pay statement, {teamMember.name}. A preview computed from your approved time and the payments
        credited to you. Nothing is paid from here.
      </p>

      <TeamTabs showFinance={canSeeAll} />

      <div className="mt-6 max-w-3xl space-y-4">
        <PayoutPeriodNav
          basePath="/team/payouts/me"
          period={inputs.period}
          settings={inputs.settings}
          isCurrent={current.from === inputs.period.from}
        />
        {inputs.error && (
          <p className="text-sm text-red-600" role="alert">
            {inputs.error}
          </p>
        )}
        <div className="rounded-lg border border-neutral-200 p-5">
          <PayoutStatement statement={mine} period={inputs.period} canApprove={teamMember.role === "Admin"} />
        </div>
      </div>
    </div>
  );
}
