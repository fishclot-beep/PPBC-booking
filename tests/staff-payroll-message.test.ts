import { strict as assert } from "node:assert";
import { test } from "node:test";
import { payrollPeriod, staffPayrollMessage } from "../src/lib/staff-payroll-message.ts";

test("Taipei query window and previous year", () => {
  assert.deepEqual(payrollPeriod(new Date("2027-01-01T00:00:00+08:00")), { allowed: true, month: "2026-12" });
  assert.equal(payrollPeriod(new Date("2027-01-04T23:59:59+08:00")).allowed, true);
  assert.equal(payrollPeriod(new Date("2027-01-05T00:00:00+08:00")).allowed, false);
});

test("cross-month shifts and different rates are included in full", () => {
  const text = staffPayrollMessage("2027-01", [
    { starts_at: "2027-01-31T22:00:00+08:00", ends_at: "2027-02-01T01:00:00+08:00", hourly_rate: "196" },
    { starts_at: "2027-01-15T10:00:00+08:00", ends_at: "2027-01-15T11:30:00+08:00", hourly_rate: "200" },
  ]);
  assert.match(text, /4 小時 30 分/);
  assert.match(text, /預計薪資：NT\$888/);
});

test("missing hourly rate is not presented as complete salary", () => {
  const text = staffPayrollMessage("2027-01", [{ starts_at: "2027-01-01T10:00:00+08:00", ends_at: "2027-01-01T11:00:00+08:00", hourly_rate: null }]);
  assert.match(text, /未設定時薪/);
  assert.doesNotMatch(text, /預計薪資/);
});

test("empty month displays zero", () => assert.match(staffPayrollMessage("2027-01", []), /預計薪資：NT\$0/));
