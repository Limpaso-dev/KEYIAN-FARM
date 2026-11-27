import { CalendarPlus } from "lucide-react";
import { ActionButton } from "../../components/resource/ActionButton";
import { fullName, money, today } from "../../lib/format";
import { refs } from "../../lib/refs";
import { PayBreakdown } from "./PayrollDetails";

const thisMonth = () => today().slice(0, 7);
const staffName = (row) => (row.employee ? `${row.employee.staffNumber} - ${fullName(row.employee)}` : "");
const sumOf = (rows, key) => rows.reduce((s, r) => s + Number(r[key] || 0), 0);

// Shared by HR (generate and adjust) and Accounts (pay).
export const payroll = {
  resource: "payroll",
  endpoint: "/hr/payroll",
  title: "Payroll",
  description: "Generating a month sends it straight to Finance for payment. Each line takes PAYE, NSSF, SHIF and the housing levy, worked out from the gross pay, and any other deductions HR adds (an advance, a loan) until the line is paid. Open a line for its workings and its e-slip.",
  singular: "Payroll line",
  createFields: null,
  formSize: "lg",
  defaultQuery: { period: thisMonth() },
  filters: [{ name: "status", label: "Status", options: "payrollStatus" }],
  editableWhen: (row) => row.status !== "paid",
  deletableWhen: (row) => row.status !== "paid",
  editFields: [
    { name: "basicSalary", label: "Basic salary (KES)", type: "number", required: true, min: 0, help: "The staff member's salary; change it for a part month" },
    { name: "statutory", label: "Statutory deductions", type: "checkbox", checkboxLabel: "Take PAYE, NSSF, SHIF and the housing levy" },
    {
      name: "deductionItems", label: "Other deductions", type: "items", addLabel: "Add deduction",
      help: "The statutory deductions are worked out again when you save",
      columns: [
        { name: "name", label: "Deduction", required: true, placeholder: "e.g. Salary advance" },
        { name: "amount", label: "Amount (KES)", type: "number", required: true, min: 0, width: 170 },
      ],
      total: (row) => row.amount,
      formatTotal: money,
    },
    { name: "notes", label: "Notes", type: "textarea" },
  ],
  toForm: (row) => ({
    basicSalary: Number(row.basicSalary),
    statutory: row.statutory,
    deductionItems: (row.deductionItems || []).map((item) => ({ name: item.name, amount: Number(item.amount) })),
    notes: row.notes || "",
  }),
  toPayload: (v) => ({
    basicSalary: v.basicSalary,
    statutory: Boolean(v.statutory),
    deductionItems: (v.deductionItems || []).filter((item) => String(item.name || "").trim() || item.amount !== "").map((item) => ({ name: item.name, amount: item.amount })),
    notes: v.notes,
  }),
  columns: [
    { key: "period", label: "Month" },
    { key: "employee", label: "Staff", render: staffName },
    { key: "department", label: "Department", render: (r, ctx) => ctx.label("departments", r.employee?.department) },
    { key: "basicSalary", label: "Basic", type: "money" },
    { key: "paye", label: "PAYE", type: "money" },
    { key: "nssf", label: "NSSF", type: "money" },
    { key: "shif", label: "SHIF", type: "money" },
    { key: "housingLevy", label: "Housing levy", type: "money" },
    { key: "otherDeductions", label: "Other", type: "money" },
    { key: "netPay", label: "Net pay", type: "money" },
    { key: "status", label: "Status", type: "status:payrollStatus" },
  ],
  expand: (row, ctx) => <PayBreakdown row={row} canPrint={Boolean(ctx.permissions?.reports?.includes("hr"))} />,
  actions: [
    {
      key: "pay", label: "Pay", allowed: (ctx) => ctx.can("payroll", "pay"), when: (r) => r.status !== "paid", path: (r) => `/hr/payroll/${r.id}/pay`,
      title: (r) => `Pay ${staffName(r)} - ${money(r.netPay)}`,
      fields: [{ name: "accountId", label: "Pay from", type: "select", ref: refs.moneyAccounts, required: true, span: 2 }, { name: "date", label: "Payment date", type: "date", required: true }],
      initial: () => ({ date: today() }),
      success: () => "Salary paid and recorded as an expense under Salaries",
    },
  ],
  footer: (rows) => rows.length > 0 && (
    <div className="flex flex-wrap justify-end gap-6 border-t border-slate-100 px-4 py-3 text-sm">
      <span className="text-slate-500">{rows.length} staff</span>
      <span>Gross pay: <strong>{money(sumOf(rows, "grossPay"))}</strong></span>
      <span>Deductions: <strong>{money(sumOf(rows, "deductions"))}</strong></span>
      <span>Net pay: <strong>{money(sumOf(rows, "netPay"))}</strong></span>
    </div>
  ),
  toolbar: (ctx) => ctx.can("payroll", "write") && (
    <ActionButton label="Generate month" icon={CalendarPlus} path="/hr/payroll/generate" onDone={(r) => ctx.notify(r?.message)} submitLabel="Generate and send to Finance"
      fields={[{ name: "period", label: "Month", type: "month", required: true, help: "Adds a line for every active staff member not already on this month's payroll, with their deductions worked out, and sends them to Finance" }]}
      initial={{ period: thisMonth() }} />
  ),
};
