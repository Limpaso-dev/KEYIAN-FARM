import { badRequest, conflict } from "../../lib/http.js";
import { parseItems, round2 } from "../../lib/validate.js";
import { payrollFigures } from "./statutory.js";

// Working out a payroll line: its gross pay, the statutory deductions (see
// ./statutory.js), the other deductions entered by HR, and its net pay.

/** The other deductions from a form, [{ name, amount }]: each named, each more than zero, in order. */
export const deductionItemsOf = (value) => {
  const items = parseItems(value ?? [], { name: "string!", amount: "decimal!" }, { min: 0, label: "the other deductions" });
  if (items.some((item) => !(item.amount > 0))) throw badRequest("Each other deduction needs an amount more than zero");
  return items.map((item, position) => ({ name: item.name, amount: round2(item.amount), position }));
};

/** The other deductions added up. */
export const totalOf = (items) => round2(items.reduce((sum, item) => sum + Number(item.amount), 0));

/**
 * A line's figures worked out again, with any of its basic salary, whether
 * statutory deductions apply, or its other deductions changed.
 */
export const workOut = (line, changes = {}) => {
  const figures = payrollFigures({
    basicSalary: changes.basicSalary ?? line.basicSalary,
    allowances: line.allowances ?? 0,
    period: line.period,
    statutory: changes.statutory ?? line.statutory,
    otherDeductions: changes.otherDeductions ?? line.otherDeductions ?? 0,
  });
  if (figures.netPay < 0) throw conflict(`The deductions on the ${line.period} payroll are more than the pay. Reduce them first.`);
  return figures;
};

/** Whether working a line out again changes what is on it. */
export const differs = (line, figures) => Object.entries(figures).some(([key, value]) => Number(line[key]) !== value);

/**
 * Lines not yet paid that were made before statutory deductions were worked
 * out (their gross pay is still 0): worked out now, once, when the server
 * starts. A line whose deductions would come to more than its pay is left
 * for HR to correct.
 */
export const refreshPayroll = async (db) => {
  const lines = await db.payroll.findMany({ where: { status: { not: "paid" }, grossPay: 0, basicSalary: { gt: 0 } } });
  let updated = 0;
  for (const line of lines) {
    const figures = payrollFigures({ basicSalary: line.basicSalary, allowances: line.allowances, period: line.period, statutory: line.statutory, otherDeductions: line.otherDeductions });
    if (figures.netPay < 0) continue;
    await db.payroll.update({ where: { id: line.id }, data: figures });
    updated += 1;
  }
  return updated;
};
