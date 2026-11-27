import test from "node:test";
import assert from "node:assert/strict";
import { nssfOn, payrollFigures, statutoryOn, taxOn } from "../src/modules/hr/statutory.js";

test("NSSF: 6% in two tiers, by the step in force for the month", () => {
  // Year 4 (from February 2026): Tier I to KES 9,000, Tier II to KES 108,000.
  assert.deepEqual(nssfOn(50000, "2026-11"), { tierOne: 540, tierTwo: 2460, total: 3000 });
  assert.deepEqual(nssfOn(150000, "2026-11"), { tierOne: 540, tierTwo: 5940, total: 6480 });
  assert.deepEqual(nssfOn(6000, "2026-11"), { tierOne: 360, tierTwo: 0, total: 360 });
  // January 2026 was still Year 3: KES 8,000 and KES 72,000.
  assert.deepEqual(nssfOn(150000, "2026-01"), { tierOne: 480, tierTwo: 3840, total: 4320 });
});

test("PAYE bands: 10%, 25%, 30%, 32.5%, 35%", () => {
  assert.equal(taxOn(24000), 2400);
  assert.equal(taxOn(32333), 4483.25);
  assert.equal(taxOn(44875), 8245.85);
  assert.equal(taxOn(855270), 261627.85);
});

test("a month's statutory deductions: SHIF and the housing levy come off before tax, then personal relief", () => {
  assert.deepEqual(statutoryOn(50000, "2026-11"), { nssf: 3000, shif: 1375, housingLevy: 750, taxablePay: 44875, taxCharged: 8245.85, personalRelief: 2400, paye: 5845.85 });
  // Under the bands' first KES 24,000 after deductions: no PAYE.
  assert.deepEqual(statutoryOn(25000, "2026-11"), { nssf: 1500, shif: 687.5, housingLevy: 375, taxablePay: 22437.5, taxCharged: 2243.75, personalRelief: 2400, paye: 0 });
  // SHIF is at least KES 300.
  assert.equal(statutoryOn(10000, "2026-11").shif, 300);
  // Not applied (a casual worker, say), or no pay: nothing.
  assert.deepEqual(Object.values(statutoryOn(50000, "2026-11", false)), [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(Object.values(statutoryOn(0, "2026-11")), [0, 0, 0, 0, 0, 0, 0]);
});

test("a payroll line: gross, the statutory deductions, other deductions and net pay", () => {
  assert.deepEqual(payrollFigures({ basicSalary: 50000, period: "2026-11", otherDeductions: 2000 }), {
    grossPay: 50000, nssf: 3000, shif: 1375, housingLevy: 750, taxablePay: 44875, taxCharged: 8245.85, personalRelief: 2400, paye: 5845.85,
    otherDeductions: 2000, deductions: 12970.85, netPay: 37029.15,
  });
  const high = payrollFigures({ basicSalary: 900000, period: "2026-11" });
  assert.deepEqual([high.taxablePay, high.paye, high.netPay], [855270, 259227.85, 596042.15]);
  const casual = payrollFigures({ basicSalary: "12000", period: "2026-11", statutory: false, otherDeductions: 500 });
  assert.deepEqual([casual.grossPay, casual.deductions, casual.netPay], [12000, 500, 11500]);
});
