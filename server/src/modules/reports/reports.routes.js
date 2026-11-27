import express from "express";
import prisma from "../../config/prisma.js";
import { canReadReport } from "../../config/access.js";
import { optionValues, REPORT_PARTS } from "../../config/catalog.js";
import { badRequest, forbidden, ok } from "../../lib/http.js";
import { periodInfo, resolvePeriod } from "../../lib/periods.js";
import { BUILDERS, fullReport } from "./builders.js";
import { DOCUMENTS } from "./hrDocuments.js";
import { MOTTO, ORGANISATION, toCsv, toPdf } from "./render.js";

const router = express.Router();

/**
 * Department reports for any period.
 *
 * GET /api/reports/department?department=sales&period=month&date=2026-11-01&format=json|csv|pdf
 *   period: day (default) | week | fortnight | month | quarter | half | year | custom
 *   date:   any day inside the period (today when left out)
 *   from, to: for period=custom
 * department=all combines every department the user may see.
 * part:   one of a department's own reports, where it has several
 *         (config/catalog.js REPORT_PARTS, e.g. Stores: out | received | stock);
 *         left out, they print together with the rest of the report.
 *         A part of documents (HR's e-slips and P9 forms) prints one per
 *         staff member, or only employeeId's.
 * /api/reports/daily is the same report (it defaults to a single day).
 */
const departmentReport = async (req, res) => {
  const range = resolvePeriod({ period: "day", ...req.query });
  const format = String(req.query.format || "json");
  if (!["json", "csv", "pdf"].includes(format)) throw badRequest("Format must be json, csv or pdf");

  const requested = String(req.query.department || req.user.department || "");
  const departments = requested === "all"
    ? optionValues("departments").filter((d) => canReadReport(req.user, d))
    : [requested];
  if (!departments.length || departments.some((d) => !BUILDERS[d])) throw badRequest("Choose a department");
  if (departments.some((d) => !canReadReport(req.user, d))) throw forbidden("You can only view your own department's report");
  const part = requested === "all" ? "" : String(req.query.part || "");

  const employeeId = req.query.employeeId ? String(req.query.employeeId) : null;

  const reports = [];
  let chosen = null;
  for (const department of departments) {
    const documents = part && REPORT_PARTS[department]?.find((p) => p.key === part && p.documents);
    if (documents) {
      chosen = documents;
      const printed = await DOCUMENTS[documents.key](prisma, range, { employeeId });
      reports.push(...printed.map((document) => ({ department, part: documents.key, ...document })));
      continue;
    }
    const report = await BUILDERS[department](prisma, range);
    chosen = part ? report.parts?.find((p) => p.key === part) : null;
    if (part && !chosen) throw badRequest("Choose one of this department's reports");
    reports.push(chosen
      ? {
        department,
        ...report,
        part: chosen.key,
        heading: `${report.title}: ${chosen.title} - ${range.label}`,
        summary: report.summary.filter((item) => item.part === chosen.key),
        sections: report.sections.filter((s) => s.part === chosen.key),
      }
      : { department, ...fullReport(report), heading: `${report.title} report - ${range.label}` });
  }

  const generatedAt = new Date().toISOString();
  const meta = { organisation: ORGANISATION, motto: MOTTO, generatedBy: req.user.name, generatedAt };
  // "Herd report" gives keiyian-livestock-herd-report-..., not "herd-report-report".
  const fileBase = chosen?.documents
    ? `keiyian-${requested}-${chosen.title.toLowerCase().replace(/\s+/g, "-")}${employeeId && reports[0]?.staffNumber ? `-${reports[0].staffNumber}` : ""}-${range.slug}`
    : `keiyian-${requested}-${chosen ? `${chosen.title.toLowerCase().replace(/\s+report$/, "").replace(/\s+/g, "-")}-` : ""}report-${range.slug}`;
  if (format === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${fileBase}.csv"`);
    return res.send(toCsv(reports, meta));
  }
  if (format === "pdf") {
    const pdf = await toPdf(reports, meta);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${fileBase}.pdf"`);
    return res.send(pdf);
  }
  return ok(res, { ...meta, period: periodInfo(range), reports });
};

router.get("/department", departmentReport);
router.get("/daily", departmentReport);

export default router;
