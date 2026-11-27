import express from "express";
import prisma from "../../config/prisma.js";
import { canReadReport, productRequestRules, requisitionRules, storeRequestRules } from "../../config/access.js";
import { ANIMAL_TYPES_BY_SEX, DAIRY_SESSIONS, OPTIONS, optionValues, REPORT_PARTS, VACCINE_INTERVAL_MONTHS } from "../../config/catalog.js";
import { ok } from "../../lib/http.js";
import { isoDay, resolvePeriod } from "../../lib/periods.js";
import { BUILDERS, fullReport } from "../reports/builders.js";

const router = express.Router();

// Reference lists for drop-downs.
router.get("/meta", (req, res) => ok(res, {
  ...OPTIONS,
  reportParts: REPORT_PARTS,
  dairySessions: DAIRY_SESSIONS,
  animalTypesBySex: ANIMAL_TYPES_BY_SEX,
  vaccineIntervals: VACCINE_INTERVAL_MONTHS,
}));

// Today's headline figures for the departments this user can see.
router.get("/dashboard", async (req, res) => {
  // Today in Nairobi.
  const today = resolvePeriod({ period: "day" });
  const date = isoDay(today.from);
  const departments = req.user.department
    ? [req.user.department]
    : optionValues("departments").filter((d) => canReadReport(req.user, d));

  const cards = [];
  for (const department of departments) {
    const report = await BUILDERS[department](prisma, today);
    cards.push({ department, title: report.title, summary: fullReport(report).summary });
  }

  const handles = productRequestRules.handles(req.user);
  const [toDecide, mine, approvedToFulfil, productRequests, storeRequests] = await Promise.all([
    requisitionRules.canDecide(req.user)
      ? prisma.requisition.count({ where: { status: "pending", requestedById: { not: req.user.id } } })
      : 0,
    req.user.department
      ? prisma.requisition.groupBy({ by: ["status"], where: { department: req.user.department, status: { in: ["pending", "returned", "approved"] } }, _count: true })
      : [],
    requisitionRules.canFulfil(req.user) ? prisma.requisition.count({ where: { status: "approved" } }) : 0,
    // Product requests waiting for this user's department (MVA: from Sales; Sales: from the administration).
    handles.length ? prisma.productRequest.count({ where: { toDepartment: { in: handles }, status: "pending" } }) : 0,
    // Store requests waiting for Stores to dispatch.
    storeRequestRules.handles(req.user) ? prisma.storeRequest.count({ where: { status: "pending" } }) : 0,
  ]);

  ok(res, {
    date,
    cards,
    requisitions: {
      toDecide,
      toFulfil: approvedToFulfil,
      department: Object.fromEntries(mine.map((row) => [row.status, row._count])),
    },
    productRequests: { toHandle: productRequests, department: handles[0] || null },
    storeRequests: { toHandle: storeRequests },
  });
});

export default router;
