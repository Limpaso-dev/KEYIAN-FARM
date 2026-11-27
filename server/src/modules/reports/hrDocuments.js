import { optionLabel } from "../../config/catalog.js";
import { MONTHS as MONTH_NAMES, monthsIn } from "../../lib/periods.js";
import { round2 } from "../../lib/validate.js";
import { ORGANISATION } from "./render.js";

// The staff documents HR prints from Reports, one per staff member, each on
// pages of its own with no sign-off lines:
//
//   E-slip     a month's pay: earnings, each deduction and the net pay
//   P9 form    the year's tax deduction card (KRA P9A), month by month
//
// Both read the payroll as it was worked out (modules/hr/statutory.js), so a
// past month prints as it was paid. ?employeeId= gives one staff member's.

const name = (person) => `${person.firstName} ${person.lastName}`;
const monthName = (period) => `${MONTH_NAMES[Number(period.slice(5)) - 1]} ${period.slice(0, 4)}`;
/** "25,000.00": amounts already written out, for the two-sided tables. */
const amount = (value) => Number(value || 0).toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const text = (label, value) => ({ label, value: value || "", type: "text" });
/** "05 Nov 2026", the day in Nairobi. */
const nairobiDay = (date) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Nairobi" }).format(date);
const money = (label, value) => ({ label, value: Number(value || 0), type: "money" });

/** The employer's KRA PIN, set on the server (EMPLOYER_KRA_PIN). */
const employerPin = () => process.env.EMPLOYER_KRA_PIN || "";

/** What prints when there is nothing to print: a page saying so. */
const nothing = (heading, title, message) => ({ heading, signatures: [], summary: [], sections: [{ title, columns: [{ key: "note", label: "Staff" }], rows: [], emptyText: message }] });

/** Two lists side by side, as on a pay slip: earnings on the left, deductions on the right. */
const sideBySide = (title, [leftTitle, left], [rightTitle, right], totals) => ({
  title,
  pairs: true,
  columns: [
    { key: "item", label: leftTitle }, { key: "value", label: "KES", align: "right" },
    { key: "item2", label: rightTitle }, { key: "value2", label: "KES", align: "right" },
  ],
  rows: Array.from({ length: Math.max(left.length, right.length) }, (_, i) => ({
    item: left[i]?.[0] ?? "",
    value: left[i] ? amount(left[i][1]) : "",
    item2: right[i]?.[0] ?? "",
    value2: right[i] ? amount(right[i][1]) : "",
  })),
  ...(totals ? { totalLabel: totals[0], totals: { value: amount(totals[1]), item2: totals[2], value2: amount(totals[3]) } } : {}),
});

// ---------------------------------------------------------------------
// E-slips
// ---------------------------------------------------------------------
const payslip = (line) => {
  const e = line.employee;
  const earnings = [["Basic salary", line.basicSalary], ...(Number(line.allowances) ? [["Allowances", line.allowances]] : [])];
  const statutory = line.statutory ? [["PAYE", line.paye], ["NSSF", line.nssf], ["SHIF", line.shif], ["Housing levy", line.housingLevy]] : [];
  const deductions = [...statutory, ...line.deductionItems.map((item) => [item.name, item.amount]), ["Total deductions", line.deductions]];
  return {
    heading: `E-slip - ${monthName(line.period)}: ${name(e)} (${e.staffNumber})`,
    staffNumber: e.staffNumber,
    signatures: [],
    summary: [
      text("Staff no.", e.staffNumber),
      text("Name", name(e)),
      text("Department", optionLabel("departments", e.department)),
      text("Job title", e.jobTitle),
      text("ID number", e.nationalId),
      text("KRA PIN", e.kraPin),
      text("NSSF no.", e.nssfNumber),
      text("SHA no.", e.shaNumber),
      text("Bank account", [e.bankName, e.bankAccount].filter(Boolean).join(", ")),
      text("Payment", line.status === "paid" && line.paidAt ? `Paid on ${nairobiDay(line.paidAt)}` : optionLabel("payrollStatus", line.status)),
    ],
    // One page: the pay, earnings beside deductions, ending in the gross and the net pay; then the PAYE workings.
    sections: [
      sideBySide("Pay", ["Earnings", earnings], ["Deductions", deductions], ["Gross pay", line.grossPay, "Net pay", line.netPay]),
      // The workings on one line, so the slip keeps to one page.
      ...(line.statutory ? [{
        title: "How PAYE was worked out",
        columns: [
          { key: "gross", label: "Gross pay", type: "money" },
          { key: "nssf", label: "Less NSSF", type: "money" },
          { key: "shif", label: "Less SHIF", type: "money" },
          { key: "levy", label: "Less housing levy", type: "money" },
          { key: "taxable", label: "Taxable pay", type: "money" },
          { key: "tax", label: "Tax charged", type: "money" },
          { key: "relief", label: "Less personal relief", type: "money" },
          { key: "paye", label: "PAYE", type: "money" },
        ],
        rows: [{
          gross: Number(line.grossPay), nssf: Number(line.nssf), shif: Number(line.shif), levy: Number(line.housingLevy),
          taxable: Number(line.taxablePay), tax: Number(line.taxCharged), relief: Number(line.personalRelief), paye: Number(line.paye),
        }],
      }] : []),
    ],
  };
};

export const payslips = async (db, range, { employeeId } = {}) => {
  const months = monthsIn(range);
  const lines = await db.payroll.findMany({
    where: { period: { in: months }, ...(employeeId ? { employeeId } : {}) },
    include: { employee: true, deductionItems: { orderBy: { position: "asc" } } },
    orderBy: [{ period: "asc" }, { employee: { staffNumber: "asc" } }],
  });
  if (lines.length) return lines.map(payslip);
  const who = employeeId ? await db.employee.findUnique({ where: { id: employeeId } }) : null;
  const when = months.map(monthName).join(", ");
  return [nothing(`E-slips - ${when}${who ? `: ${name(who)} (${who.staffNumber})` : ""}`, "E-slips", `No payroll${who ? ` for ${name(who)}` : ""} for ${when}.`)];
};

// ---------------------------------------------------------------------
// P9 forms (KRA P9A, the tax deduction card)
// ---------------------------------------------------------------------
// Short headings, so the year (twelve months and the total) keeps to one page:
// E is the retirement contribution (NSSF), H the post-retirement medical fund,
// I owner-occupied (mortgage) interest, J the deductions E to I, K = D - J, O = L - M - N.
const P9_COLUMNS = [
  { key: "month", label: "Month" },
  { key: "a", label: "A Basic salary", type: "money" },
  { key: "b", label: "B Benefits", type: "money" },
  { key: "c", label: "C Quarters", type: "money" },
  { key: "d", label: "D Gross pay", type: "money" },
  { key: "e", label: "E Pension (NSSF)", type: "money" },
  { key: "f", label: "F Housing levy", type: "money" },
  { key: "g", label: "G SHIF", type: "money" },
  { key: "h", label: "H Medical fund", type: "money" },
  { key: "i", label: "I Mortgage interest", type: "money" },
  { key: "j", label: "J Deductions E to I", type: "money" },
  { key: "k", label: "K Chargeable pay", type: "money" },
  { key: "l", label: "L Tax charged", type: "money" },
  { key: "m", label: "M Personal relief", type: "money" },
  { key: "n", label: "N Insurance relief", type: "money" },
  { key: "o", label: "O PAYE tax", type: "money" },
];
const P9_AMOUNTS = P9_COLUMNS.slice(1).map((c) => c.key);

/** A month of the tax deduction card from its payroll line. */
const p9Month = (line) => {
  const a = Number(line.basicSalary);
  const d = Number(line.grossPay);
  const e = Number(line.nssf);
  const f = Number(line.housingLevy);
  const g = Number(line.shif);
  const j = round2(e + f + g);
  return { a, b: 0, c: 0, d, e, f, g, h: 0, i: 0, j, k: round2(Math.max(0, d - j)), l: Number(line.taxCharged), m: Number(line.personalRelief), n: 0, o: Number(line.paye) };
};

const p9Form = (employee, year, lines) => {
  const byMonth = new Map(lines.map((line) => [Number(line.period.slice(5)), line]));
  const rows = MONTH_NAMES.map((month, index) => {
    const line = byMonth.get(index + 1);
    return { month, ...(line ? p9Month(line) : Object.fromEntries(P9_AMOUNTS.map((key) => [key, ""]))) };
  });
  const totals = Object.fromEntries(P9_AMOUNTS.map((key) => [key, round2(rows.reduce((total, row) => total + Number(row[key] || 0), 0))]));
  return {
    heading: `P9A Tax deduction card ${year}: ${name(employee)} (${employee.staffNumber})`,
    staffNumber: employee.staffNumber,
    signatures: [],
    // As on KRA's form; the year's totals are the table's last line.
    summary: [
      text("Employer's name", ORGANISATION),
      text("Employer's PIN", employerPin()),
      text("Year of income", String(year)),
      text("Employee's main name", employee.lastName),
      text("Employee's other names", employee.firstName),
      text("Employee's PIN", employee.kraPin),
    ],
    sections: [{ title: `Tax deduction card ${year}`, columns: P9_COLUMNS, rows, totals }],
  };
};

export const p9Forms = async (db, range, { employeeId } = {}) => {
  const year = range.lastDay.getUTCFullYear();
  const lines = await db.payroll.findMany({
    where: { period: { startsWith: `${year}-` }, ...(employeeId ? { employeeId } : {}) },
    include: { employee: true },
    orderBy: [{ employee: { staffNumber: "asc" } }, { period: "asc" }],
  });
  const people = [...new Map(lines.map((line) => [line.employeeId, line.employee])).values()];
  if (people.length) return people.map((person) => p9Form(person, year, lines.filter((line) => line.employeeId === person.id)));
  const who = employeeId ? await db.employee.findUnique({ where: { id: employeeId } }) : null;
  return [nothing(`P9A Tax deduction card ${year}${who ? `: ${name(who)} (${who.staffNumber})` : ""}`, `Tax deduction card ${year}`, `No payroll${who ? ` for ${name(who)}` : ""} in ${year}.`)];
};

/** The documents a department's report parts print, by part. */
export const DOCUMENTS = { payslips, p9: p9Forms };
