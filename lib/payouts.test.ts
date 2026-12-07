import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computePayouts,
  parsePayoutPeriod,
  payoutPeriodFor,
  payoutsCsv,
  periodLabel,
  settingsFrom,
  shiftPayoutPeriod,
  type CommissionBasisRow,
  type PayoutSettings,
  type PayoutTimeEntry,
} from "./payouts";

const base = { biweekly_anchor: "2026-01-05", commission_start_date: "2026-11-01" };
const monthly: PayoutSettings = { ...base, cadence: "monthly" };
const weekly: PayoutSettings = { ...base, cadence: "weekly" };
const biweekly: PayoutSettings = { ...base, cadence: "biweekly" };

test("periods: monthly, weekly (Mon to Sun), biweekly from the anchor", () => {
  assert.deepEqual(payoutPeriodFor("2026-02-14", monthly), { from: "2026-02-01", to: "2026-02-28" });
  assert.deepEqual(payoutPeriodFor("2026-12-07", weekly), { from: "2026-12-07", to: "2026-12-13" });
  assert.deepEqual(payoutPeriodFor("2026-12-06", weekly), { from: "2026-11-30", to: "2026-12-06" });
  // Anchor Jan 5; Jan 5 + 14 * 24 = Dec 21, so Dec 7 is in Dec 7 to Dec 20.
  assert.deepEqual(payoutPeriodFor("2026-12-07", biweekly), { from: "2026-12-07", to: "2026-12-20" });
  assert.deepEqual(payoutPeriodFor("2026-12-06", biweekly), { from: "2026-11-23", to: "2026-12-06" });
  // Before the anchor still lands on 14-day blocks.
  assert.deepEqual(payoutPeriodFor("2026-01-01", biweekly), { from: "2025-12-22", to: "2026-01-04" });
});

test("periods: prev / next, across year ends and month lengths", () => {
  const dec = payoutPeriodFor("2026-12-07", monthly);
  assert.deepEqual(shiftPayoutPeriod(dec, monthly, 1), { from: "2027-01-01", to: "2027-01-31" });
  assert.deepEqual(shiftPayoutPeriod(dec, monthly, -10), { from: "2026-02-01", to: "2026-02-28" });
  const bw = payoutPeriodFor("2026-12-07", biweekly);
  assert.deepEqual(shiftPayoutPeriod(bw, biweekly, -1), { from: "2026-11-23", to: "2026-12-06" });
  assert.deepEqual(shiftPayoutPeriod(bw, weekly, 1), { from: "2026-12-21", to: "2026-12-27" });
});

test("periods: URL parsing, labels and settings fallback", () => {
  assert.deepEqual(parsePayoutPeriod("2026-11-17", monthly), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(parsePayoutPeriod("garbage", monthly, "2026-12-07"), { from: "2026-12-01", to: "2026-12-31" });
  assert.equal(periodLabel({ from: "2026-11-01", to: "2026-11-30" }, monthly), "November 2026");
  assert.equal(periodLabel({ from: "2026-11-23", to: "2026-12-06" }, biweekly), "Nov 23 to Dec 6, 2026");
  assert.deepEqual(settingsFrom(null), monthly);
  assert.deepEqual(settingsFrom({ cadence: "weekly" as const, biweekly_anchor: "x" }), weekly);
  assert.equal(settingsFrom({ commission_start_date: "2026-12-01" }).commission_start_date, "2026-12-01");
});

// Nov 2026 (CST, UTC-6). Ann: approved project, management and internal,
// sales (never on statements), pending management and manual, open entries.
// Bob: commission only.
const NOV = { from: "2026-11-01", to: "2026-11-30" };
const START = "2026-11-01";
const rates = { projectHourly: 60, managementHourly: 50, commissionPct: 10 };
let n = 0;
const entry = (p: Partial<PayoutTimeEntry>): PayoutTimeEntry => ({
  id: `e${++n}`,
  user_id: "ann",
  entry_type: "project",
  clock_in: "2026-11-10T15:00:00Z",
  clock_out: "2026-11-10T17:00:00Z",
  net_minutes: 120,
  counts_toward_pay: true,
  needs_approval: false,
  manual: false,
  ...p,
});
const entries: PayoutTimeEntry[] = [
  entry({}), // 2h project x 60 = $120
  entry({ entry_type: "sales", net_minutes: 90 }), // commission-only: left out
  entry({ entry_type: "internal", net_minutes: 30, manual: true }), // approved manual, $0 undecided
  entry({ entry_type: "management", net_minutes: 60 }), // approved, 1h x 50 = $50
  entry({ entry_type: "management", net_minutes: 45, counts_toward_pay: false, needs_approval: true }),
  entry({ entry_type: "project", net_minutes: 100, counts_toward_pay: false, needs_approval: true, manual: true }),
  entry({ entry_type: "sales", net_minutes: 50, counts_toward_pay: false, needs_approval: true, manual: true }), // left out
  entry({ clock_out: null, net_minutes: 500 }), // still clocked in
  entry({ entry_type: "sales", clock_out: null, net_minutes: 20 }), // sales, left out
  // Oct 31 9pm Central = Nov 1 03:00 UTC: belongs to October.
  entry({ clock_in: "2026-11-01T03:00:00Z", clock_out: "2026-11-01T04:00:00Z", net_minutes: 60 }),
  // Nov 30 11pm Central = Dec 1 05:00 UTC: belongs to November.
  entry({ clock_in: "2026-12-01T05:00:00Z", clock_out: "2026-12-01T05:30:00Z", net_minutes: 30 }),
];
const basis = (p: Partial<CommissionBasisRow>): CommissionBasisRow => ({
  transaction_id: `t${++n}`,
  paid_date: "2026-11-05",
  amount: 5000,
  project_id: "p1",
  project_name: "Acme",
  credited_to: "bob",
  share: 1,
  credit_basis: "deal",
  subscription: false,
  related_party: false,
  ...p,
});
const rows: CommissionBasisRow[] = [
  basis({}), // $500
  basis({ amount: -1000, paid_date: "2026-11-20" }), // refund: -$100
  basis({ amount: 3000, share: 0.5, credit_basis: "salesperson", subscription: true, project_name: "Subco" }), // $150
  basis({ amount: 3000, share: 0.5, credit_basis: "salesperson", credited_to: "ann", subscription: true, project_name: "Subco" }), // $150
  basis({ amount: 2500, paid_date: "2026-11-12", related_party: true, project_name: "Grad Co" }), // $0, shown
  basis({ amount: 2000, credited_to: null, credit_basis: "none", project_name: "Orphan" }),
  basis({ paid_date: "2026-12-01" }), // outside the period
];
const model = (over: Partial<Parameters<typeof computePayouts>[0]> = {}) =>
  computePayouts({ period: NOV, entries, basis: rows, rates, commissionStart: START, ...over });

test("hours: project at 60, approved management at 50, internal $0 undecided, sales left out", () => {
  const ann = model().statements.find((s) => s.memberId === "ann")!;
  assert.deepEqual(
    ann.hours.map((h) => [h.type, h.minutes, h.rate, h.amount, h.rateUndecided]),
    [
      ["project", 150, 60, 150, false], // 120 + the Nov 30 late-night 30
      ["management", 60, 50, 50, false],
      ["internal", 30, 0, 0, true],
    ]
  );
  assert.equal(ann.hoursMinutes, 240);
  assert.equal(ann.hoursPay, 200);
  assert.equal(ann.hoursPriced, true);
});

test("hours: approved vs pending; pending and open kept out of the total", () => {
  const ann = model().statements.find((s) => s.memberId === "ann")!;
  assert.equal(ann.pending.minutes, 145); // 45 management + 100 manual; pending sales left out
  assert.equal(ann.pending.managementMinutes, 45);
  assert.equal(ann.pending.manualMinutes, 100);
  assert.equal(ann.pending.byType.sales, 0);
  assert.equal(ann.openEntries, 1); // the open sales entry isn't counted
  assert.equal(ann.commissionTotal, 150);
  assert.equal(ann.total, 350);
  // Someone with only sales time gets no statement at all.
  const salesOnly = computePayouts({
    period: NOV,
    entries: [entry({ user_id: "sam", entry_type: "sales" })],
    basis: [],
    rates,
    commissionStart: START,
  });
  assert.equal(salesOnly.statements.length, 0);
});

test("commission: % of each payment x share, refunds negative, related party $0, uncredited apart", () => {
  const m = model();
  const bob = m.statements.find((s) => s.memberId === "bob")!;
  assert.deepEqual(
    bob.commission.map((c) => [c.date, c.payment, c.share, c.commission, c.refund, c.subscription, c.status]),
    [
      ["2026-11-05", 5000, 1, 500, false, false, "earned"],
      ["2026-11-05", 3000, 0.5, 150, false, true, "earned"],
      ["2026-11-12", 2500, 1, 0, false, false, "related_party"],
      ["2026-11-20", -1000, 1, -100, true, false, "earned"],
    ]
  );
  assert.equal(bob.commissionTotal, 550);
  assert.equal(bob.total, 550);
  assert.equal(bob.hours.length, 0);
  assert.deepEqual(m.uncredited.map((c) => [c.projectName, c.commission]), [["Orphan", 200]]);
  assert.deepEqual(m.totals, { hoursPay: 200, commission: 700, total: 900, pendingMinutes: 145 });
  // Highest total first.
  assert.deepEqual(m.statements.map((s) => s.memberId), ["bob", "ann"]);
});

test("commission: payments before the start date are shown at $0", () => {
  const bob = model({ commissionStart: "2026-11-10" }).statements.find((s) => s.memberId === "bob")!;
  assert.deepEqual(
    bob.commission.map((c) => [c.date, c.commission, c.status]),
    [
      ["2026-11-05", 0, "before_rule"],
      ["2026-11-05", 0, "before_rule"],
      ["2026-11-12", 0, "related_party"],
      ["2026-11-20", -100, "earned"], // a refund after the start still counts
    ]
  );
  assert.equal(bob.commissionTotal, -100);
});

test("hours with no project rate set are flagged, not priced", () => {
  const ann = model({ basis: [], rates: { ...rates, projectHourly: null } }).statements.find(
    (s) => s.memberId === "ann"
  )!;
  assert.equal(ann.hoursPriced, false);
  assert.equal(ann.hoursPay, 50); // management only (internal is $0)
});

test("CSV: lines, labels, pending and earn-up marked not in total, quotes escaped", () => {
  const csv = payoutsCsv(model(), NOV, (id) => (id === "ann" ? 'Ann "A"' : "Bob"));
  const lines = csv.split("\n");
  assert.equal(lines[0], '"Person","Period","Line","Detail","Date","Hours","Rate","Payment","Share","Commission %","Amount","In total"');
  assert.ok(lines.includes('"Bob","2026-11-01 to 2026-11-30","Commission (refund)","Acme","2026-11-20","","","-1000","1","10","-100","Yes"'));
  assert.ok(lines.includes('"Bob","2026-11-01 to 2026-11-30","Commission","Grad Co (Related party: no commission)","2026-11-12","","","2500","1","10","0","Yes"'));
  assert.ok(lines.includes('"Ann ""A""","2026-11-01 to 2026-11-30","Hours","Internal: rate undecided","","0.5","0","","","","0","Yes"'));
  assert.ok(lines.includes('"Ann ""A""","2026-11-01 to 2026-11-30","Pending approval","Management","","0.75","","","","","","No"'));
  assert.ok(lines.includes('"Ann ""A""","2026-11-01 to 2026-11-30","Total","","","4","","","","","350",""'));
  assert.ok(!lines.some((l) => l.includes('"Sales"')));
  assert.ok(lines.some((l) => l.includes('"Earn-up","Earn-up: not calculated yet"')));
  assert.ok(lines.some((l) => l.startsWith('"Nobody credited"')));
});
