"use client";

import { Fragment, useMemo, useState } from "react";
import { money } from "@/lib/deals/money";
import { formatMinutes, formatPayDate } from "@/lib/timeclock";
import {
  COMMISSION_STATUS_LABELS,
  payoutsCsv,
  type PayoutModel,
  type PayoutPeriod,
} from "@/lib/payouts";
import type { TeamMember } from "@/lib/types";
import PayoutStatement from "@/components/team/PayoutStatement";

// Team > Payouts (Admin/Manager): one summary row per person, expand for the
// line items, Export CSV. A preview: computed on read, nothing is stored.
export default function PayoutsTab({
  model,
  period,
  members,
  isAdmin,
}: {
  model: PayoutModel;
  period: PayoutPeriod;
  members: Pick<TeamMember, "id" | "name">[];
  isAdmin: boolean;
}) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const nameOf = useMemo(() => {
    const names = new Map(members.map((m) => [m.id, m.name]));
    return (id: string) => names.get(id) ?? "Unknown";
  }, [members]);

  function toggle(id: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exportCsv() {
    const csv = payoutsCsv(model, period, nameOf);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `fullylaunched-payouts-${period.from}-to-${period.to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const head = "px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-neutral-500";
  const num = "px-3 py-2 text-right tabular-nums";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={exportCsv}
          disabled={model.statements.length === 0 && model.uncredited.length === 0}
          className="rounded-md border border-neutral-300 px-3 py-1 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
        >
          Export CSV
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-neutral-200">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50">
              <th className={head}>Person</th>
              <th className={`${head} text-right`}>Approved hours</th>
              <th className={`${head} text-right`}>Hours pay</th>
              <th className={`${head} text-right`}>Commission</th>
              <th className={`${head} text-right`}>Pending</th>
              <th className={`${head} text-right`}>Total</th>
            </tr>
          </thead>
          <tbody>
            {model.statements.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-neutral-500">
                  No hours or commission in this period.
                </td>
              </tr>
            )}
            {model.statements.map((s) => {
              const isOpen = open.has(s.memberId);
              return (
                <Fragment key={s.memberId}>
                  <tr className="border-b border-neutral-100">
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => toggle(s.memberId)}
                        aria-expanded={isOpen}
                        className="flex items-center gap-1 font-medium text-foreground"
                      >
                        <span aria-hidden className="w-3 text-neutral-400">
                          {isOpen ? "▾" : "▸"}
                        </span>
                        {nameOf(s.memberId)}
                      </button>
                    </td>
                    <td className={num}>{s.hoursMinutes ? formatMinutes(s.hoursMinutes) : ""}</td>
                    <td className={num}>
                      {s.hoursMinutes ? money(s.hoursPay) : ""}
                      {!s.hoursPriced && <span className="block text-xs text-red-700">rate not set</span>}
                    </td>
                    <td className={num}>{s.commission.length ? money(s.commissionTotal) : ""}</td>
                    <td className={`${num} text-indigo-700`}>
                      {s.pending.minutes ? formatMinutes(s.pending.minutes) : ""}
                    </td>
                    <td className={`${num} font-medium text-foreground`}>{money(s.total)}</td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-neutral-200 bg-neutral-50/50">
                      <td colSpan={6} className="px-6 py-4">
                        <PayoutStatement statement={s} period={period} canApprove={isAdmin} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-neutral-200 bg-neutral-50 font-medium">
              <td className="px-3 py-2 text-foreground">All</td>
              <td className={num} />
              <td className={num}>{money(model.totals.hoursPay)}</td>
              <td className={num}>{money(model.totals.commission)}</td>
              <td className={`${num} text-indigo-700`}>
                {model.totals.pendingMinutes ? formatMinutes(model.totals.pendingMinutes) : ""}
              </td>
              <td className={num}>{money(model.totals.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      {model.uncredited.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
          <h2 className="font-semibold text-amber-800">Payments with nobody to credit</h2>
          <p className="mt-1 text-amber-800">
            No signed deal and no salesperson on the project, so no one gets this commission. Set the
            salesperson on the project to credit it.
          </p>
          <ul className="mt-2 space-y-1 text-amber-900">
            {model.uncredited.map((c) => (
              <li key={c.transactionId}>
                {formatPayDate(c.date)} · {c.projectName} · {money(c.payment)} payment ·{" "}
                {c.status === "earned" ? `${money(c.commission)} commission` : COMMISSION_STATUS_LABELS[c.status]}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs text-neutral-500">
        Preview: computed from the time clock and Transactions each time the page loads. Nothing is closed,
        stored or paid. Hours are approved time only: project and management at their rates, internal at $0
        (rate undecided), sales time not paid hourly. Pending time is not in any total. Commission goes to the
        signed deal&apos;s owner, else the project&apos;s salespeople (split equally), by paid date; payments
        before the commission start date and related-party projects earn none.
      </p>
    </div>
  );
}
