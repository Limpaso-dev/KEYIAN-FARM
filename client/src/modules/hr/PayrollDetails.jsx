import { Link } from "react-router-dom";
import { FileText } from "lucide-react";
import { money } from "../../lib/format";
import { eslipPath } from "./staff";

const Line = ({ term, value, strong, muted }) => (
  <div className={`flex items-baseline justify-between gap-4 border-b border-slate-200 py-1.5 ${strong ? "font-semibold text-slate-900" : muted ? "text-slate-500" : "text-slate-700"}`}>
    <dt>{term}</dt>
    <dd className="tabular-nums">{money(value)}</dd>
  </div>
);

/** A payroll line opened up: what was deducted and why, and its e-slip. */
export const PayBreakdown = ({ row, canPrint }) => {
  const statutory = row.statutory ? [["PAYE", row.paye], ["NSSF", row.nssf], ["SHIF", row.shif], ["Housing levy", row.housingLevy]] : [];
  const others = (row.deductionItems || []).map((item) => [item.name, item.amount]);
  return (
    <div className="grid gap-x-10 gap-y-5 text-sm lg:grid-cols-[minmax(0,20rem)_minmax(0,20rem)_1fr]">
      <dl>
        <Line term="Gross pay" value={row.grossPay} strong />
        {[...statutory, ...others].map(([term, value]) => <Line key={term} term={term} value={value} />)}
        <Line term="Total deductions" value={row.deductions} strong />
        <Line term="Net pay" value={row.netPay} strong />
      </dl>
      {row.statutory ? (
        <dl>
          <Line term="Taxable pay" value={row.taxablePay} muted />
          <Line term="Tax charged" value={row.taxCharged} muted />
          <Line term="Less personal relief" value={row.personalRelief} muted />
          <Line term="PAYE" value={row.paye} />
        </dl>
      ) : (
        <p className="text-slate-600">No statutory deductions on this line.</p>
      )}
      <div className="space-y-2">
        {row.notes && <p className="whitespace-pre-line text-slate-700">{row.notes}</p>}
        {canPrint && (
          <Link to={eslipPath(row.employeeId, row.period)} className="inline-flex items-center gap-1.5 font-medium text-primary-700 hover:text-primary-900 hover:underline">
            <FileText size={15} aria-hidden /> Open the e-slip
          </Link>
        )}
      </div>
    </div>
  );
};
