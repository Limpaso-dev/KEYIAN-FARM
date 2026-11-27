import { round2 } from "../../lib/validate.js";

// Kenya's statutory payroll deductions, worked out on each payroll line.
//
// The rates are as they stood in November 2026. They change by law: PAYE
// with a Finance Act (in force from July), NSSF in steps each February
// (NSSF Act 2013, Third Schedule). When one changes, add it here with the
// month it starts; payroll already worked out keeps the figures it was
// worked out with, so e-slips and P9 forms for past months do not change.
//
//   Gross pay       basic salary (staff get no allowances)
//   NSSF            6% of gross: Tier I up to the lower earnings limit,
//                   Tier II from there up to the upper limit (the employer
//                   pays the same again)
//   SHIF            2.75% of gross, at least KES 300
//   Housing levy    1.5% of gross (the employer pays the same again)
//   Taxable pay     gross less NSSF, SHIF and the housing levy
//   Tax charged     the PAYE bands on taxable pay
//   PAYE            tax charged less personal relief (KES 2,400), never below 0

/** NSSF limits by the month each step starts; the latest step whose month has come applies. */
export const NSSF_STEPS = [
  { from: "2024-02", lower: 7000, upper: 36000 },
  { from: "2025-02", lower: 8000, upper: 72000 },
  { from: "2026-02", lower: 9000, upper: 108000 },
];
export const NSSF_RATE = 0.06;
export const SHIF_RATE = 0.0275;
export const SHIF_MINIMUM = 300;
export const HOUSING_LEVY_RATE = 0.015;
export const PERSONAL_RELIEF = 2400;
/** Monthly PAYE bands: [upper end of the band, rate]. */
export const PAYE_BANDS = [
  [24000, 0.1],
  [32333, 0.25],
  [500000, 0.3],
  [800000, 0.325],
  [Infinity, 0.35],
];
/** The fixed ceiling on a retirement contribution allowed against tax each month (P9 column E3). */
export const PENSION_CEILING = 30000;

/** The NSSF step for a payroll month ("YYYY-MM"). */
export const nssfStep = (period) => [...NSSF_STEPS].reverse().find((step) => step.from <= period) || NSSF_STEPS[0];

/** The employee's NSSF on a gross pay: Tier I and Tier II. */
export const nssfOn = (gross, period) => {
  const { lower, upper } = nssfStep(period);
  const tierOne = round2(Math.min(gross, lower) * NSSF_RATE);
  const tierTwo = round2(Math.max(0, Math.min(gross, upper) - lower) * NSSF_RATE);
  return { tierOne, tierTwo, total: round2(tierOne + tierTwo) };
};

/** Tax charged on a month's taxable pay, band by band. */
export const taxOn = (taxable) => {
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of PAYE_BANDS) {
    if (taxable > lower) tax += (Math.min(taxable, upper) - lower) * rate;
    lower = upper;
  }
  return round2(tax);
};

const NONE = { nssf: 0, shif: 0, housingLevy: 0, taxablePay: 0, taxCharged: 0, personalRelief: 0, paye: 0 };

/** The statutory deductions on a month's gross pay; none when they do not apply. */
export const statutoryOn = (grossPay, period, applies = true) => {
  if (!applies || !(grossPay > 0)) return { ...NONE };
  const nssf = nssfOn(grossPay, period).total;
  const shif = round2(Math.max(SHIF_MINIMUM, grossPay * SHIF_RATE));
  const housingLevy = round2(grossPay * HOUSING_LEVY_RATE);
  const taxablePay = round2(Math.max(0, grossPay - nssf - shif - housingLevy));
  const taxCharged = taxOn(taxablePay);
  return { nssf, shif, housingLevy, taxablePay, taxCharged, personalRelief: PERSONAL_RELIEF, paye: round2(Math.max(0, taxCharged - PERSONAL_RELIEF)) };
};

/**
 * A payroll line's figures: gross pay, the statutory deductions (when they
 * apply), the other deductions, their total and the net pay.
 */
export const payrollFigures = ({ basicSalary, allowances = 0, period, statutory = true, otherDeductions = 0 }) => {
  const grossPay = round2(Number(basicSalary) + Number(allowances));
  const figures = statutoryOn(grossPay, period, statutory);
  const other = round2(Number(otherDeductions));
  const deductions = round2(figures.nssf + figures.shif + figures.housingLevy + figures.paye + other);
  return { grossPay, ...figures, otherDeductions: other, deductions, netPay: round2(grossPay - deductions) };
};
