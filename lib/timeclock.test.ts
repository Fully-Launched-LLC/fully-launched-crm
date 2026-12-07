import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkManualEntry,
  countsTowardPay,
  manualEarliestDate,
  manualRange,
  needsApproval,
  payInstant,
  payMidnight,
  type ManualEntryInput,
} from "./timeclock";

test("payInstant: Central wall clock to UTC, both sides of DST", () => {
  // CST (UTC-6) in December, CDT (UTC-5) in July.
  assert.equal(payInstant("2026-12-03", "09:00").toISOString(), "2026-12-03T15:00:00.000Z");
  assert.equal(payInstant("2026-07-03", "09:00").toISOString(), "2026-07-03T14:00:00.000Z");
  assert.equal(payInstant("2026-12-03", "23:59").toISOString(), "2026-12-04T05:59:00.000Z");
  // Fall back (Nov 1, 2026): 1:30 happens twice; the first (CDT) is used.
  assert.equal(payInstant("2026-11-01", "01:30").toISOString(), "2026-11-01T06:30:00.000Z");
  assert.equal(payInstant("2026-11-01", "03:00").toISOString(), "2026-11-01T09:00:00.000Z");
  // Midnight is unchanged by the refactor.
  assert.equal(payMidnight("2026-03-08").toISOString(), "2026-03-08T06:00:00.000Z");
});

test("approval rule: management and manual entries need approval", () => {
  const base = { approved_at: null as string | null };
  assert.equal(needsApproval({ ...base, entry_type: "project" }), false);
  assert.equal(needsApproval({ ...base, entry_type: "project", manual: false }), false);
  assert.equal(needsApproval({ ...base, entry_type: "management" }), true);
  assert.equal(needsApproval({ ...base, entry_type: "project", manual: true }), true);
  assert.equal(countsTowardPay({ ...base, entry_type: "sales", manual: true }), false);
  const approved = { approved_at: "2026-12-04T00:00:00Z" };
  assert.equal(countsTowardPay({ ...approved, entry_type: "sales", manual: true }), true);
  assert.equal(countsTowardPay({ ...approved, entry_type: "management" }), true);
});

// "Now" = Dec 7, 2026, 12:00 Central.
const NOW = Date.parse("2026-12-07T18:00:00Z");
const good: ManualEntryInput = {
  date: "2026-12-04",
  start: "09:00",
  end: "11:30",
  accomplished: "Built the homepage",
  reason: "Forgot to clock in",
};
const check = (patch: Partial<ManualEntryInput>, isAdmin = false) =>
  checkManualEntry({ ...good, ...patch }, { isAdmin, now: NOW });
const errorOf = (patch: Partial<ManualEntryInput>, isAdmin = false) => {
  const r = check(patch, isAdmin);
  return r.ok ? null : r.error;
};

test("checkManualEntry: a valid entry gives Central instants and minutes", () => {
  const r = check({});
  assert.ok(r.ok);
  assert.equal(r.clockIn.toISOString(), "2026-12-04T15:00:00.000Z");
  assert.equal(r.clockOut.toISOString(), "2026-12-04T17:30:00.000Z");
  assert.equal(r.minutes, 150);
});

test("checkManualEntry: required fields", () => {
  assert.equal(errorOf({ date: "" }), "Pick a date.");
  assert.equal(errorOf({ date: "2026-02-31" }), "Pick a date.");
  assert.equal(errorOf({ start: "" }), "Start and end times are required.");
  assert.equal(errorOf({ end: "25:00" }), "Start and end times are required.");
  assert.match(errorOf({ accomplished: " abc " })!, /at least 5 characters/);
  assert.equal(errorOf({ reason: "   " }), "Give a reason for adding this time.");
});

test("checkManualEntry: end after start, at most 16 hours", () => {
  assert.match(errorOf({ start: "11:00", end: "11:00" })!, /end time must be after/);
  assert.match(errorOf({ start: "22:00", end: "02:00" })!, /second entry on the next day/);
  assert.ok(check({ start: "06:00", end: "22:00" }).ok); // exactly 16h
  assert.match(errorOf({ start: "06:00", end: "22:01" })!, /longer than 16 hours/);
  assert.match(errorOf({ start: "06:00", end: "22:01" }, true)!, /longer than 16 hours/);
});

test("checkManualEntry: only the past", () => {
  assert.ok(check({ date: "2026-12-07", start: "09:00", end: "12:00" }).ok); // ends at now
  assert.match(errorOf({ date: "2026-12-07", start: "09:00", end: "12:01" })!, /in the past/);
  assert.match(errorOf({ date: "2026-12-08" }, true)!, /in the past/);
});

test("checkManualEntry: non-Admins only back 14 days (Central), Admins any date", () => {
  assert.equal(manualEarliestDate("2026-12-07"), "2026-11-23");
  assert.ok(check({ date: "2026-11-23" }).ok);
  assert.match(errorOf({ date: "2026-11-22" })!, /more than 14 days ago/);
  assert.ok(check({ date: "2026-11-22" }, true).ok);
  assert.ok(check({ date: "2026-01-05" }, true).ok);
});

test("manualRange: null until complete; minutes can be negative", () => {
  assert.equal(manualRange("2026-12-04", "", "10:00"), null);
  assert.equal(manualRange("not a date", "09:00", "10:00"), null);
  assert.equal(manualRange("2026-12-04", "09:00", "10:15")!.minutes, 75);
  assert.equal(manualRange("2026-12-04", "10:00", "09:00")!.minutes, -60);
});
