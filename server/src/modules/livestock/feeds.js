import express from "express";
import prisma from "../../config/prisma.js";
import { optionLabel } from "../../config/catalog.js";
import { allow } from "../../middleware/auth.js";
import { crud } from "../../lib/crud.js";
import { badRequest, conflict, ok } from "../../lib/http.js";
import { dayText, nairobiToday } from "../../lib/periods.js";
import { parseItems, round2 } from "../../lib/validate.js";
import { feedText, groupWhere, inHerdOn } from "./herd.js";

// Feeds: the farm's feed formulations, and the feed given each day to a
// group of the herd. A formulation is a batch's ingredients in kg; what each
// is of the mix follows from them.

const router = express.Router();

/** The ingredients of a batch, in kg: each named once, each more than zero. */
const ingredientsOf = (body) => {
  const lines = parseItems(body, { ingredient: "string!", quantity: "decimal!" }, { label: "the ingredients" });
  if (lines.some((line) => !(line.quantity > 0))) throw badRequest("Each ingredient needs its kg, more than zero");
  const names = lines.map((line) => line.ingredient.toLowerCase());
  const twice = names.find((name, index) => names.indexOf(name) !== index);
  if (twice) throw badRequest(`${lines[names.indexOf(twice)].ingredient} is listed twice`);
  return lines.map((line, position) => ({ ingredient: line.ingredient, quantity: round2(line.quantity), position }));
};

const sameMix = (before, after) => before.length === after.length
  && before.every((line, index) => line.ingredient === after[index].ingredient && Number(line.quantity) === after[index].quantity);

router.use("/feed-formulations", crud({
  resource: "feedFormulations",
  model: "feedFormulation",
  fields: { name: "string!", herdGroup: "option:herdGroups!", feedingRate: "string", notes: "text", isActive: "bool" },
  include: { ingredients: { orderBy: { position: "asc" } }, _count: { select: { feedings: true } } },
  search: ["name"],
  filters: ["herdGroup", "isActive"],
  orderBy: [{ isActive: "desc" }, { name: "asc" }],
  prepare: async (data, { req, tx, existing }) => {
    if (data.name) {
      const taken = await tx.feedFormulation.findFirst({
        where: { name: { equals: data.name, mode: "insensitive" }, ...(existing ? { id: { not: existing.id } } : {}) },
      });
      if (taken) throw conflict(`There is already a formulation named ${taken.name}`);
    }
    if (existing && req.body.ingredients === undefined) return;
    const ingredients = ingredientsOf(req.body.ingredients);
    if (!existing) {
      data.ingredients = { create: ingredients };
      return;
    }
    // Once feed has been given from it, the mix stays as it was given.
    const before = await tx.feedIngredient.findMany({ where: { formulationId: existing.id }, orderBy: { position: "asc" } });
    if (sameMix(before, ingredients)) return;
    if (await tx.feeding.count({ where: { formulationId: existing.id } })) {
      throw conflict("Feed has been given from this formulation, so its ingredients stay as they were. Add the new mix as a new formulation, and mark this one not in use.");
    }
    data.ingredients = { deleteMany: {}, create: ingredients };
  },
  beforeDelete: async (formulation, { tx }) => {
    if (await tx.feeding.count({ where: { formulationId: formulation.id } })) {
      throw conflict("Feed has been given from this formulation. Mark it not in use instead of deleting it.");
    }
  },
}));

/** The animals of a group (in a dairy, when one is named) in the herd on a day. */
const animalsIn = (tx, { herdGroup, dairy, date }) =>
  tx.animal.count({ where: { ...inHerdOn(date), ...groupWhere(herdGroup), ...(dairy ? { dairy } : {}) } });

const changed = (data, existing, keys) => keys.some((key) => {
  if (data[key] === undefined) return false;
  const before = existing[key];
  return data[key] instanceof Date && before instanceof Date ? data[key].getTime() !== before.getTime() : (data[key] ?? null) !== (before ?? null);
});

/**
 * Feed given: a formulation (in kg, while it is in use), a feed on the list,
 * or "Other" by name; more than nothing; and the animals fed, as entered or
 * the group's animals (in the dairy) that day.
 */
const checkFeeding = async (tx, data, existing = {}) => {
  const merged = { ...existing, ...data };
  if (merged.feed === "formulation") {
    if (!merged.formulationId) throw badRequest("Choose the formulation");
    if (merged.formulationId !== existing.formulationId) {
      const formulation = await tx.feedFormulation.findUnique({ where: { id: merged.formulationId } });
      if (!formulation) throw badRequest("Choose a formulation from the list");
      if (!formulation.isActive) throw badRequest(`${formulation.name} is not in use`);
    }
    if (data.unit && data.unit !== "kg") throw badRequest("A formulation is given in kg");
    data.unit = "kg";
    if (merged.feedName) data.feedName = null;
  } else {
    if (merged.formulationId) data.formulationId = null;
    if (merged.feed === "other" && !merged.feedName) throw badRequest("Write the name of the feed");
    if (merged.feed !== "other" && merged.feedName) data.feedName = null;
    if (!merged.unit) data.unit = "kg";
  }
  if (data.quantity !== undefined) {
    if (!(data.quantity > 0)) throw badRequest("Enter the quantity given, more than zero");
    data.quantity = round2(data.quantity);
  }
  if (data.animals != null && data.animals < 1) throw badRequest("Animals fed must be at least 1");
  // Left blank, or the group, dairy or day changed: the group's animals that day.
  const count = data.animals === null || (data.animals === undefined && (!existing.id || changed(data, existing, ["herdGroup", "dairy", "date"])));
  if (!count) return;
  const animals = await animalsIn(tx, merged);
  if (!animals) {
    const where = merged.dairy ? ` in ${optionLabel("dairies", merged.dairy)}` : "";
    throw badRequest(`No ${optionLabel("herdGroups", merged.herdGroup).toLowerCase()}${where} were in the herd on ${dayText(merged.date)}. Enter the number of animals fed.`);
  }
  data.animals = animals;
};

router.use("/feedings", crud({
  resource: "feedings",
  model: "feeding",
  fields: {
    date: "date!",
    dairy: "option:dairies",
    herdGroup: "option:herdGroups!",
    feed: "option:feeds!",
    formulationId: "id",
    feedName: "string",
    quantity: "decimal!",
    unit: "option:feedUnits",
    animals: "int",
    notes: "text",
  },
  include: { formulation: { select: { id: true, name: true } } },
  dateField: "date",
  filters: ["dairy", "herdGroup", "feed", "formulationId"],
  search: ["feedName", "notes"],
  // The search box also finds a formulation by its name.
  listWhere: (where, query) => {
    const term = String(query.search || "").trim();
    return term ? { ...where, OR: [...(where.OR || []), { formulation: { name: { contains: term, mode: "insensitive" } } }] } : where;
  },
  orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  prepare: (data, { tx, existing }) => checkFeeding(tx, data, existing),
}));

/**
 * The herd today for the dashboard: the animals of each type, those under
 * treatment, and the feed given today by feed.
 */
router.get("/herd-summary", allow("animals", "read"), async (req, res) => {
  const day = nairobiToday();
  const [types, treating, feedings] = await Promise.all([
    prisma.animal.groupBy({ by: ["animalType"], where: { status: "active" }, _count: true }),
    prisma.healthRecordAnimal.findMany({
      where: { healthRecord: { outcome: "under_treatment" }, animal: { status: "active" } },
      distinct: ["animalId"],
      select: { animalId: true },
    }),
    prisma.feeding.findMany({ where: { date: day }, include: { formulation: { select: { name: true } } } }),
  ]);
  const fed = new Map();
  for (const feeding of feedings) {
    const key = `${feedText(feeding)}|${feeding.unit}`;
    const line = fed.get(key) || { feed: feedText(feeding), unit: feeding.unit, quantity: 0 };
    line.quantity = round2(line.quantity + Number(feeding.quantity));
    fed.set(key, line);
  }
  ok(res, {
    types: Object.fromEntries(types.map((row) => [row.animalType, row._count])),
    total: types.reduce((sum, row) => sum + row._count, 0),
    underTreatment: treating.length,
    feedToday: [...fed.values()].sort((a, b) => b.quantity - a.quantity),
  });
});

export default router;
