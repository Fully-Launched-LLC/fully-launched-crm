// Phase 2 Payouts, read-only preview (migration 046). Pure functions: the
// pages load the rows, everything here turns them into statements. Nothing
// is stored, closed or locked; every number is computed on read.
//
// Rules (CLAUDE.md "Roadmap: Phase 2 decisions"):
// - Hours: time_entries_net.net_minutes where counts_toward_pay (approved
//   time only), closed entries, bucketed by the America/Chicago day of
//   clock_in. Project at deal_settings.project_hourly_rate; management
//   (approved) at deal_settings.management_hourly_rate; internal $0 for now
//   ("Internal: rate undecided"); sales time is not on payout statements at
//   all (salespeople are commission-only; it stays on Timesheets). Luke,
//   Dec 7.
// - Pending: entries that need approval (unapproved management or manual
//   time, sales excluded), shown separately and never in the total.
// - Commission: deal_settings.commission_pct of each paid client payment in
//   the period (by paid date), credited by payout_commission_basis() (signed
//   deal owner, else the project's salespeople split equally). Refunds are
//   negative payments and give negative lines. $0 lines: payments dated
//   before payout_settings.commission_start_date ("Before commission rule")
//   and projects flagged related_party ("Related party: no commission").
// - Earn-up: not calculated yet.

import { round2 } from "@/lib/deals/money";
import {
  firstOfMonth,
  isPayDate,
  lastOfMonth,
  payDateOf,
  payWeekMonday,
  shiftPayDate,
  formatPayDate,
  ENTRY_TYPES,
  ENTRY_TYPE_LABELS,
  type PayDate,
} from "@/lib/timeclock";
import type { TimeEntryType } from "@/lib/types";

// ---------------------------------------------------------------------------
// Periods

export type PayoutCadence = "weekly" | "biweekly" | "monthly";

export const CADENCE_LABELS: Record<PayoutCadence, string> = {
  weekly: "Weekly (Monday to Sunday)",
  biweekly: "Every two weeks",
  monthly: "Monthly",
};

export type PayoutSettings = {
  cadence: PayoutCadence;
  // A Monday; biweekly periods are 14-day blocks counted from it.
  biweekly_anchor: PayDate;
  // Client payments dated before this earn no commission.
  commission_start_date: PayDate;
};

export const DEFAULT_PAYOUT_SETTINGS: PayoutSettings = {
  cadence: "monthly",
  biweekly_anchor: "2026-01-05",
  commission_start_date: "2026-11-01",
};

// Whole America/Chicago days, inclusive.
export type PayoutPeriod = { from: PayDate; to: PayDate };

function dayNumber(date: PayDate) {
  const [y, m, d] = date.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

// The period containing `date`.
export function payoutPeriodFor(date: PayDate, settings: PayoutSettings): PayoutPeriod {
  switch (settings.cadence) {
    case "monthly":
      return { from: firstOfMonth(date), to: lastOfMonth(date) };
    case "weekly": {
      const from = payWeekMonday(date);
      return { from, to: shiftPayDate(from, 6) };
    }
    case "biweekly": {
      const blocks = Math.floor((dayNumber(date) - dayNumber(settings.biweekly_anchor)) / 14);
      const from = shiftPayDate(settings.biweekly_anchor, blocks * 14);
      return { from, to: shiftPayDate(from, 13) };
    }
  }
}

// The period `steps` periods before (negative) or after (positive) `period`.
export function shiftPayoutPeriod(
  period: PayoutPeriod,
  settings: PayoutSettings,
  steps: number
): PayoutPeriod {
  let p = period;
  for (let i = 0; i < Math.abs(steps); i++) {
    p = payoutPeriodFor(steps > 0 ? shiftPayDate(p.to, 1) : shiftPayDate(p.from, -1), settings);
  }
  return p;
}

// From ?from= in the URL: the period containing that date, else the
// current one.
export function parsePayoutPeriod(
  from: unknown,
  settings: PayoutSettings,
  today: PayDate = payDateOf()
): PayoutPeriod {
  return payoutPeriodFor(isPayDate(from) ? from : today, settings);
}

// "November 2026" for a month, else "Nov 30 to Dec 13, 2026".
export function periodLabel(period: PayoutPeriod, settings: PayoutSettings) {
  if (settings.cadence === "monthly") {
    return formatPayDate(period.from, { month: "long", day: undefined, year: "numeric" });
  }
  return `${formatPayDate(period.from)} to ${formatPayDate(period.to, { year: "numeric" })}`;
}

export function settingsFrom(row: Partial<PayoutSettings> | null): PayoutSettings {
  const cadence =
    row?.cadence && row.cadence in CADENCE_LABELS ? row.cadence : DEFAULT_PAYOUT_SETTINGS.cadence;
  const anchor = isPayDate(row?.biweekly_anchor)
    ? row!.biweekly_anchor
    : DEFAULT_PAYOUT_SETTINGS.biweekly_anchor;
  const start = isPayDate(row?.commission_start_date)
    ? row!.commission_start_date
    : DEFAULT_PAYOUT_SETTINGS.commission_start_date;
  return { cadence, biweekly_anchor: anchor, commission_start_date: start };
}

// ---------------------------------------------------------------------------
// Inputs

export type PayoutRates = {
  // deal_settings.project_hourly_rate; null = not set (hours can't be priced).
  projectHourly: number | null;
  managementHourly: number;
  commissionPct: number;
};

// Entry types on payout statements. Sales time isn't: salespeople are
// commission-only (their hours stay on Timesheets).
export const PAID_ENTRY_TYPES = ENTRY_TYPES.filter((t) => t !== "sales");

// Internal time pays $0 until its rate is decided.
export const RATE_UNDECIDED_TYPES: TimeEntryType[] = ["internal"];
export const INTERNAL_RATE_LABEL = "Internal: rate undecided";

export function rateFor(type: TimeEntryType, rates: PayoutRates): number | null {
  if (type === "management") return rates.managementHourly;
  if (type === "project") return rates.projectHourly;
  return 0; // internal (undecided); sales never reaches here
}

// The time_entries_net columns payouts read.
export type PayoutTimeEntry = {
  id: string;
  user_id: string;
  entry_type: TimeEntryType;
  clock_in: string;
  clock_out: string | null;
  net_minutes: number;
  counts_toward_pay: boolean;
  needs_approval: boolean;
  manual: boolean;
};

// A row of payout_commission_basis().
export type CommissionBasisRow = {
  transaction_id: string;
  paid_date: PayDate;
  amount: number;
  project_id: string | null;
  project_name: string | null;
  credited_to: string | null;
  share: number;
  credit_basis: "deal" | "salesperson" | "none";
  subscription: boolean;
  related_party: boolean;
};

// ---------------------------------------------------------------------------
// Statements

export type HourLine = {
  type: TimeEntryType;
  minutes: number;
  rate: number | null;
  // null when the rate isn't set.
  amount: number | null;
  // Internal: paid $0 until a rate is decided.
  rateUndecided: boolean;
};

// earned: pct of the payment. before_rule / related_party: $0, shown.
export type CommissionStatus = "earned" | "before_rule" | "related_party";

export const COMMISSION_STATUS_LABELS: Record<CommissionStatus, string> = {
  earned: "",
  before_rule: "Before commission rule",
  related_party: "Related party: no commission",
};

export type CommissionLine = {
  transactionId: string;
  date: PayDate;
  projectName: string;
  payment: number;
  share: number;
  pct: number;
  commission: number;
  refund: boolean;
  // Project has a subscription; commission on subscription payments is
  // undecided (CLAUDE.md), so these are flagged.
  subscription: boolean;
  basis: CommissionBasisRow["credit_basis"];
  status: CommissionStatus;
};

export type Statement = {
  memberId: string;
  hours: HourLine[]; // only types with time
  hoursMinutes: number;
  hoursPay: number;
  // False when some hours have no rate (project hourly rate not set).
  hoursPriced: boolean;
  commission: CommissionLine[];
  commissionTotal: number;
  pending: {
    byType: Record<TimeEntryType, number>;
    minutes: number;
    managementMinutes: number;
    manualMinutes: number;
  };
  // Still clocked in: not counted until clocked out.
  openEntries: number;
  total: number;
};

export function emptyStatement(memberId: string): Statement {
  return {
    memberId,
    hours: [],
    hoursMinutes: 0,
    hoursPay: 0,
    hoursPriced: true,
    commission: [],
    commissionTotal: 0,
    pending: {
      byType: { project: 0, management: 0, sales: 0, internal: 0 },
      minutes: 0,
      managementMinutes: 0,
      manualMinutes: 0,
    },
    openEntries: 0,
    total: 0,
  };
}

export function commissionStatus(
  row: Pick<CommissionBasisRow, "paid_date" | "related_party">,
  commissionStart: PayDate
): CommissionStatus {
  if (row.paid_date < commissionStart) return "before_rule";
  if (row.related_party) return "related_party";
  return "earned";
}

export function commissionLine(
  row: CommissionBasisRow,
  pct: number,
  commissionStart: PayDate
): CommissionLine {
  const amount = Number(row.amount);
  const share = Number(row.share);
  const status = commissionStatus(row, commissionStart);
  return {
    transactionId: row.transaction_id,
    date: row.paid_date,
    projectName: row.project_name ?? "Deleted project",
    payment: amount,
    share,
    pct,
    commission: status === "earned" ? round2((amount * share * pct) / 100) : 0,
    refund: amount < 0,
    subscription: row.subscription,
    basis: row.credit_basis,
    status,
  };
}

export type PayoutModel = {
  // One per person with any hours, commission, pending or open time,
  // highest total first.
  statements: Statement[];
  // Payments nobody is credited for (no signed deal, no salesperson).
  uncredited: CommissionLine[];
  totals: { hoursPay: number; commission: number; total: number; pendingMinutes: number };
};

export function computePayouts(args: {
  period: PayoutPeriod;
  entries: PayoutTimeEntry[];
  basis: CommissionBasisRow[];
  rates: PayoutRates;
  commissionStart: PayDate;
}): PayoutModel {
  const { period, rates } = args;
  const byMember = new Map<string, Statement>();
  const get = (id: string) => {
    let s = byMember.get(id);
    if (!s) byMember.set(id, (s = emptyStatement(id)));
    return s;
  };
  const inPeriod = (d: PayDate) => d >= period.from && d <= period.to;

  const minutesByMember = new Map<string, Record<TimeEntryType, number>>();
  for (const e of args.entries) {
    if (e.entry_type === "sales") continue; // commission-only, not on statements
    if (!inPeriod(payDateOf(new Date(e.clock_in)))) continue;
    const s = get(e.user_id);
    if (e.clock_out === null) {
      s.openEntries += 1;
      continue;
    }
    if (e.counts_toward_pay) {
      const m = minutesByMember.get(e.user_id) ?? { project: 0, management: 0, sales: 0, internal: 0 };
      m[e.entry_type] += e.net_minutes;
      minutesByMember.set(e.user_id, m);
    } else if (e.needs_approval) {
      s.pending.byType[e.entry_type] += e.net_minutes;
      s.pending.minutes += e.net_minutes;
      if (e.manual) s.pending.manualMinutes += e.net_minutes;
      else s.pending.managementMinutes += e.net_minutes;
    }
  }

  for (const [memberId, minutes] of Array.from(minutesByMember)) {
    const s = get(memberId);
    for (const type of PAID_ENTRY_TYPES) {
      if (!minutes[type]) continue;
      const rate = rateFor(type, rates);
      const amount = rate === null ? null : round2((minutes[type] / 60) * rate);
      s.hours.push({
        type,
        minutes: minutes[type],
        rate,
        amount,
        rateUndecided: RATE_UNDECIDED_TYPES.includes(type),
      });
      s.hoursMinutes += minutes[type];
      if (amount === null) s.hoursPriced = false;
      else s.hoursPay = round2(s.hoursPay + amount);
    }
  }

  const uncredited: CommissionLine[] = [];
  for (const row of args.basis) {
    if (!inPeriod(row.paid_date)) continue;
    const line = commissionLine(row, rates.commissionPct, args.commissionStart);
    if (!row.credited_to) {
      uncredited.push(line);
      continue;
    }
    const s = get(row.credited_to);
    s.commission.push(line);
    s.commissionTotal = round2(s.commissionTotal + line.commission);
  }

  const statements = Array.from(byMember.values());
  for (const s of statements) {
    s.commission.sort((a, b) => a.date.localeCompare(b.date));
    s.total = round2(s.hoursPay + s.commissionTotal);
  }
  statements.sort((a, b) => b.total - a.total);

  return {
    statements,
    uncredited,
    totals: {
      hoursPay: round2(statements.reduce((t, s) => t + s.hoursPay, 0)),
      commission: round2(statements.reduce((t, s) => t + s.commissionTotal, 0)),
      total: round2(statements.reduce((t, s) => t + s.total, 0)),
      pendingMinutes: statements.reduce((t, s) => t + s.pending.minutes, 0),
    },
  };
}

// ---------------------------------------------------------------------------
// CSV

export const EARN_UP_PLACEHOLDER = "Earn-up: not calculated yet";

const csvCell = (v: string | number | null | undefined) =>
  '"' + String(v ?? "").replace(/"/g, '""') + '"';

export const PAYOUT_CSV_HEADERS = [
  "Person",
  "Period",
  "Line",
  "Detail",
  "Date",
  "Hours",
  "Rate",
  "Payment",
  "Share",
  "Commission %",
  "Amount",
  "In total",
];

function commissionCsvRow(who: string, period: string, c: CommissionLine, inTotal: string) {
  const notes = [
    COMMISSION_STATUS_LABELS[c.status],
    c.subscription ? "subscription commission undecided" : "",
  ].filter(Boolean);
  return [
    who, period, c.refund ? "Commission (refund)" : "Commission",
    c.projectName + (notes.length ? ` (${notes.join("; ")})` : ""),
    c.date, "", "", c.payment, c.share, c.pct, c.commission, inTotal,
  ];
}

// One row per line, then a total row per person. Pending lines and the
// earn-up placeholder are included with In total = No.
export function payoutsCsv(
  model: PayoutModel,
  period: PayoutPeriod,
  nameOf: (id: string) => string
): string {
  const label = `${period.from} to ${period.to}`;
  const rows: (string | number | null)[][] = [];
  const hours = (m: number) => round2(m / 60);
  for (const s of model.statements) {
    const who = nameOf(s.memberId);
    for (const h of s.hours) {
      rows.push([
        who, label, "Hours",
        h.rateUndecided ? INTERNAL_RATE_LABEL : ENTRY_TYPE_LABELS[h.type],
        "", hours(h.minutes), h.rate, "", "", "", h.amount, "Yes",
      ]);
    }
    for (const c of s.commission) rows.push(commissionCsvRow(who, label, c, "Yes"));
    for (const type of PAID_ENTRY_TYPES) {
      const m = s.pending.byType[type];
      if (m) rows.push([who, label, "Pending approval", ENTRY_TYPE_LABELS[type], "", hours(m), "", "", "", "", "", "No"]);
    }
    rows.push([who, label, "Earn-up", EARN_UP_PLACEHOLDER, "", "", "", "", "", "", "", "No"]);
    rows.push([who, label, "Total", "", "", hours(s.hoursMinutes), "", "", "", "", s.total, ""]);
  }
  for (const c of model.uncredited) rows.push(commissionCsvRow("Nobody credited", label, c, "No"));
  return [PAYOUT_CSV_HEADERS, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
}
