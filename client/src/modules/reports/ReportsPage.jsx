import { useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { FileBarChart2, FileDown, FileSpreadsheet, Printer } from "lucide-react";
import { PeriodPicker } from "../../components/reports/PeriodPicker";
import { ReportSheets } from "../../components/reports/ReportSheets";
import { Alert, Button, Card, PageHeader, Select, Spinner } from "../../components/ui/ui";
import { useAuth } from "../../context/useAuth";
import { currentSection, defaultReportDepartment, findNavItem, linksOf, sectionsFor } from "../../navigation";
import { download, errorMessage } from "../../lib/api";
import { cx } from "../../lib/cx";
import { fullName, today } from "../../lib/format";
import { PERIOD_OPTIONS, periodParams, switchPeriod } from "../../lib/periods";
import { showError } from "../../lib/toast";
import { useFetch } from "../../lib/useFetch";

/**
 * Department reports for any period - a day (urgent), a week, two weeks, a
 * month, a quarter, a half year, a year or a custom range, shown as the A4
 * pages it prints on. Print gives just those pages; the PDF has the same
 * pages and CSV (Excel) the same tables.
 */
const ReportsPage = () => {
  const auth = useAuth();
  const { permissions, meta } = auth;
  const allowed = permissions?.reports || [];
  // The report shown is the one in the address (?department=stores&part=out): it is chosen from the Reports dropdown in the sidebar.
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  const navItem = findNavItem("/reports");
  const shown = currentSection(navItem, auth, search);
  const several = linksOf(sectionsFor(navItem, auth)).length > 1;
  const asked = params.get("department");
  const department = asked && (allowed.includes(asked) || (asked === "all" && allowed.length > 1)) ? asked : defaultReportDepartment(auth);
  // Some departments' reports come in parts (Stores: stock out, goods received, stock remaining), printed alone or together.
  const parts = department && department !== "all" ? meta?.reportParts?.[department] || [] : [];
  const part = parts.find((p) => p.key === params.get("part"));
  // The period can come in the address too (?period=month&date=2026-11-01), from a link on a payroll line or a profile.
  const [chosenPeriod, setPeriod] = useState(() => {
    const asked = params.get("period");
    return asked && asked !== "custom" && PERIOD_OPTIONS.some((o) => o.value === asked) ? { period: asked, date: params.get("date") || today() } : { period: "day", date: today() };
  });
  // A staff document is for its own kind of period: e-slips for a month, P9 forms for a year.
  const kinds = part?.period ? [part.period] : null;
  const period = kinds && !kinds.includes(chosenPeriod.period) ? switchPeriod(chosenPeriod, kinds[0]) : chosenPeriod;
  // Staff documents are for every staff member, or the one chosen (kept in the address).
  const staffList = useFetch(part?.perStaff ? "/hr/employees" : null, { limit: 2000 });
  const employeeId = part?.perStaff ? params.get("employeeId") || "" : "";
  const chosenStaff = staffList.data?.find((s) => s.id === employeeId);
  const chooseStaff = (value) => {
    const next = new URLSearchParams(params);
    if (value) next.set("employeeId", value);
    else next.delete("employeeId");
    setParams(next, { replace: true });
  };
  const [busy, setBusy] = useState("");
  const query = { department, ...(part ? { part: part.key } : {}), ...(employeeId ? { employeeId } : {}), ...periodParams(period) };
  const { data, loading, error: loadError } = useFetch(department ? "/reports/department" : null, query);
  const reports = data?.reports || [];

  const get = async (format) => {
    setBusy(format);
    try {
      const slug = (text) => text.toLowerCase().replace(/\s+report$/, "").replace(/\s+/g, "-");
      const when = data?.period?.slug || "report";
      const file = part?.documents
        ? `keiyian-${department}-${slug(part.title)}${chosenStaff ? `-${chosenStaff.staffNumber}` : ""}-${when}`
        : `keiyian-${department}-${part ? `${slug(part.title)}-` : ""}report-${when}`;
      await download("/reports/department", { ...query, format }, `${file}.${format}`);
    } catch (err) {
      showError(errorMessage(err, "The report could not be downloaded. Please try again."), "Download failed");
    } finally {
      setBusy("");
    }
  };

  return (
    <div>
      <PageHeader
        icon={FileBarChart2}
        eyebrow="Reports"
        title={shown?.crumb || "Reports"}
        description={`For a day, a week, two weeks, a month, a quarter, a half year or a year. Print it, or download it as PDF or for Excel.${several ? " Other reports are under Reports in the sidebar." : ""}`}
      />
      <Card className="mb-6 space-y-4 p-4 sm:p-5">
        {part?.perStaff && (
          <label className="block max-w-md text-xs font-medium text-slate-500">
            Staff member
            <Select
              className="mt-1 block"
              placeholder={`All staff, one ${part.period === "year" ? "form" : "slip"} each`}
              options={(staffList.data || []).map((s) => ({ value: s.id, label: `${s.staffNumber} - ${fullName(s)}${s.status === "active" ? "" : ` (${auth.label("employeeStatus", s.status)})`}` }))}
              value={employeeId}
              onChange={(e) => chooseStaff(e.target.value)}
            />
          </label>
        )}
        <PeriodPicker value={period} onChange={setPeriod} kinds={kinds} />
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <p className="text-sm text-slate-600">
            {data?.period ? <><span className="font-semibold text-slate-900">{data.period.label}</span><span className="text-slate-400"> · </span>{data.period.rangeText}</> : " "}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={Printer} disabled={!reports.length || loading} onClick={() => window.print()}>Print</Button>
            <Button icon={FileDown} loading={busy === "pdf"} disabled={!department || Boolean(busy)} onClick={() => get("pdf")}>Download PDF</Button>
            <Button variant="secondary" icon={FileSpreadsheet} loading={busy === "csv"} disabled={!department || Boolean(busy)} onClick={() => get("csv")}>Excel (CSV)</Button>
          </div>
        </div>
      </Card>

      <Alert tone="error" className="mb-4">{loadError}</Alert>
      {!allowed.length && <Alert tone="info">Your account does not have access to any department reports.</Alert>}
      {loading && !data && <Spinner label="Building report..." />}
      <div className={cx("transition-opacity", loading && data && "opacity-60")}>
        <ReportSheets reports={reports} meta={data} />
      </div>
    </div>
  );
};

export default ReportsPage;
