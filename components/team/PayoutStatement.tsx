import Link from "next/link";
import { money } from "@/lib/deals/money";
import { ENTRY_TYPE_LABELS, formatMinutes, formatPayDate } from "@/lib/timeclock";
import {
  COMMISSION_STATUS_LABELS,
  EARN_UP_PLACEHOLDER,
  INTERNAL_RATE_LABEL,
  type PayoutPeriod,
  type Statement,
} from "@/lib/payouts";

const BASIS_LABEL = { deal: "Signed deal owner", salesperson: "Salesperson", none: "" } as const;

const cell = "px-3 py-1.5";
const head = "px-3 py-1.5 text-left text-xs font-medium text-neutral-500";
const num = "px-3 py-1.5 text-right tabular-nums";

// One person's payout statement for a period: hours by type (project,
// management, internal; sales time isn't on statements), commission lines,
// pending time (not in the total), the earn-up placeholder, total.
// Read-only; used by Team > Payouts (expanded row) and /team/payouts/me.
export default function PayoutStatement({
  statement: s,
  period,
  canApprove,
}: {
  statement: Statement;
  period: PayoutPeriod;
  // Admins get a link to approve pending time on Timesheets.
  canApprove: boolean;
}) {
  const timesheets = `/team/timesheets?from=${period.from}&to=${period.to}`;
  return (
    <div className="space-y-4 text-sm">
      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Hours (approved)</h3>
        {s.hours.length === 0 ? (
          <p className="mt-1 text-neutral-500">No approved hours in this period.</p>
        ) : (
          <table className="mt-1 w-full max-w-xl border-collapse">
            <thead>
              <tr className="border-b border-neutral-200">
                <th className={head}>Type</th>
                <th className={`${head} text-right`}>Hours</th>
                <th className={`${head} text-right`}>Rate</th>
                <th className={`${head} text-right`}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {s.hours.map((h) => (
                <tr key={h.type} className="border-b border-neutral-100">
                  <td className={cell}>{h.rateUndecided ? INTERNAL_RATE_LABEL : ENTRY_TYPE_LABELS[h.type]}</td>
                  <td className={num}>{formatMinutes(h.minutes)}</td>
                  <td className={num}>
                    {h.rateUndecided ? "Undecided" : h.rate === null ? "Not set" : `${money(h.rate)}/hr`}
                  </td>
                  <td className={num}>{h.amount === null ? "" : money(h.amount)}</td>
                </tr>
              ))}
              <tr className="font-medium">
                <td className={cell}>Hours</td>
                <td className={num}>{formatMinutes(s.hoursMinutes)}</td>
                <td />
                <td className={num}>{money(s.hoursPay)}</td>
              </tr>
            </tbody>
          </table>
        )}
        {!s.hoursPriced && (
          <p className="mt-1 text-xs text-red-700">
            The project hourly rate isn&apos;t set (Settings &gt; Deal Desk), so some hours aren&apos;t priced.
          </p>
        )}
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Commission</h3>
        {s.commission.length === 0 ? (
          <p className="mt-1 text-neutral-500">No commission in this period.</p>
        ) : (
          <table className="mt-1 w-full border-collapse">
            <thead>
              <tr className="border-b border-neutral-200">
                <th className={head}>Paid</th>
                <th className={head}>Project</th>
                <th className={`${head} text-right`}>Payment</th>
                <th className={`${head} text-right`}>Share</th>
                <th className={`${head} text-right`}>Rate</th>
                <th className={`${head} text-right`}>Commission</th>
              </tr>
            </thead>
            <tbody>
              {s.commission.map((c) => (
                <tr key={c.transactionId} className="border-b border-neutral-100">
                  <td className={`${cell} whitespace-nowrap`}>{formatPayDate(c.date)}</td>
                  <td className={cell}>
                    {c.projectName}
                    <span className="ml-2 text-xs text-neutral-500">{BASIS_LABEL[c.basis]}</span>
                    {c.status !== "earned" && (
                      <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-xs text-neutral-700">
                        {COMMISSION_STATUS_LABELS[c.status]}
                      </span>
                    )}
                    {c.refund && (
                      <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-700">Refund</span>
                    )}
                    {c.subscription && (
                      <span
                        title="Commission on subscription payments is undecided"
                        className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-700"
                      >
                        Subscription: commission undecided
                      </span>
                    )}
                  </td>
                  <td className={num}>{money(c.payment)}</td>
                  <td className={num}>{c.share === 1 ? "All" : `${Math.round(c.share * 100)}%`}</td>
                  <td className={num}>{c.status === "earned" ? `${c.pct}%` : "0%"}</td>
                  <td className={`${num} ${c.commission < 0 ? "text-red-700" : ""}`}>{money(c.commission)}</td>
                </tr>
              ))}
              <tr className="font-medium">
                <td className={cell} colSpan={5}>Commission</td>
                <td className={num}>{money(s.commissionTotal)}</td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      {s.pending.minutes > 0 && (
        <p className="rounded-md bg-indigo-50 px-3 py-2 text-indigo-700">
          {formatMinutes(s.pending.minutes)} waiting for approval
          {s.pending.managementMinutes > 0 && `, ${formatMinutes(s.pending.managementMinutes)} management`}
          {s.pending.manualMinutes > 0 && `, ${formatMinutes(s.pending.manualMinutes)} added manually`}. Not in
          the total until an Admin approves it.{" "}
          {canApprove ? (
            <Link href={timesheets} className="font-medium underline">
              Approve on Timesheets
            </Link>
          ) : (
            <Link href={timesheets} className="underline">
              See it on Timesheets
            </Link>
          )}
        </p>
      )}
      {s.openEntries > 0 && (
        <p className="text-neutral-600">
          {s.openEntries} {s.openEntries === 1 ? "entry is" : "entries are"} still clocked in and not counted
          until clocked out.
        </p>
      )}
      <p className="text-neutral-500">{EARN_UP_PLACEHOLDER}</p>
      <p className="text-xs text-neutral-500">
        Sales time isn&apos;t paid hourly (commission only); it stays on Timesheets.
      </p>
      <p className="text-base font-semibold text-foreground">Total: {money(s.total)}</p>
    </div>
  );
}
