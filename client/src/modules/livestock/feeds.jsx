import { daysAgo, inputDate, number, today } from "../../lib/format";
import { refs } from "../../lib/refs";
import { batchKg, feedText, shareOf } from "./herd";
import { FormulationSheet } from "./HerdRecords";

// Feeds: the farm's feed formulations (each ingredient of a batch in kg, and
// its share of the mix) and the feed given each day to a group of the herd.

const kg = (value) => `${number(value)} kg`;

const ingredientsField = {
  name: "ingredients", label: "Ingredients of one batch", type: "items", addLabel: "Add ingredient", required: true,
  help: "Each ingredient's kg in one batch; its share of the mix follows from them",
  columns: [
    { name: "ingredient", label: "Ingredient", required: true, placeholder: "e.g. Maize germ" },
    { name: "quantity", label: "Kg", type: "number", required: true, min: 0, width: 130 },
    { name: "share", label: "Of the mix", type: "display", width: 110, render: (row, rows) => shareOf(row.quantity, batchKg(rows)) },
  ],
  totals: (rows) => ({ quantity: kg(batchKg(rows)), share: batchKg(rows) > 0 ? "100%" : "" }),
};

export const formulations = {
  resource: "feedFormulations",
  endpoint: "/livestock/feed-formulations",
  title: "Feed formulations",
  description: "Each ration as the farm mixes it: the ingredients of one batch in kg and each one's share of the mix, who it is for and how much to feed. Once feed has been given from a formulation its ingredients stay as they were, so a new mix is added as a new formulation.",
  singular: "Formulation",
  createLabel: "Add formulation",
  formSize: "lg",
  filters: [
    { type: "search", placeholder: "Formulation name" },
    { name: "herdGroup", label: "For", options: "herdGroups" },
    { name: "isActive", label: "In use", options: [{ value: "true", label: "In use" }, { value: "false", label: "Not in use" }] },
  ],
  defaultQuery: { isActive: "true" },
  columns: [
    { key: "name", label: "Formulation" },
    { key: "herdGroup", label: "For", type: "option:herdGroups" },
    { key: "ingredients", label: "Ingredients", render: (r) => <span className="block max-w-sm">{r.ingredients.map((line) => line.ingredient).join(", ")}</span> },
    { key: "batch", label: "Batch", className: "whitespace-nowrap text-right tabular-nums", render: (r) => kg(batchKg(r.ingredients)) },
    { key: "feedingRate", label: "Feeding rate" },
    { key: "isActive", label: "In use", type: "bool" },
  ],
  expand: (r, ctx) => <FormulationSheet formulation={r} label={ctx.label} />,
  createFields: [
    { name: "name", label: "Name", required: true, placeholder: "e.g. Lactating cow meal" },
    { name: "herdGroup", label: "For", type: "select", options: "herdGroups", required: true },
    {
      type: "note", name: "givenNote", showIf: (v) => v._count?.feedings > 0,
      render: () => <p className="border-l-2 border-amber-400 pl-3 text-sm text-slate-700">Feed has been given from this formulation, so its ingredients stay as they are. For a new mix, add a new formulation and mark this one not in use.</p>,
    },
    ingredientsField,
    { name: "feedingRate", label: "Feeding rate", placeholder: "e.g. 1 kg per 2 litres of milk" },
    { name: "isActive", label: "In use", type: "checkbox", checkboxLabel: "In use: feed can be given from it" },
    { name: "notes", label: "Notes", type: "textarea", placeholder: "e.g. how it is mixed" },
  ],
  createInitial: () => ({ isActive: true, ingredients: [{ ingredient: "", quantity: "" }] }),
  toForm: (row) => ({ ...row, ingredients: row.ingredients.map((line) => ({ ingredient: line.ingredient, quantity: Number(line.quantity) })) }),
  toPayload: (v) => ({
    name: v.name,
    herdGroup: v.herdGroup,
    feedingRate: v.feedingRate,
    notes: v.notes,
    isActive: Boolean(v.isActive),
    ingredients: (v.ingredients || []).filter((line) => String(line.ingredient || "").trim() || line.quantity !== "").map((line) => ({ ingredient: line.ingredient, quantity: line.quantity })),
  }),
};

// ---------------------------------------------------------------------
// Feeding
// ---------------------------------------------------------------------

const isFormulation = (v) => v.feed === "formulation";
/** The unit a feed is usually given in. */
const UNIT_OF = { hay: "bales" };
/** A change of group, dairy or day counts the animals fed again. */
const recount = () => ({ animals: "" });

const feedingFields = [
  { name: "date", label: "Date", type: "date", required: true, onSelect: recount },
  { name: "herdGroup", label: "Fed to", type: "select", options: "herdGroups", required: true, onSelect: recount },
  {
    name: "dairy", label: "Dairy", type: "select", options: "dairies", placeholder: "Not in a dairy / both dairies", onSelect: recount,
    help: "The group's animals in this dairy; leave it empty for both dairies or animals not kept in one",
  },
  { name: "feed", label: "Feed", type: "select", options: "feeds", required: true, onSelect: (_, v) => ({ unit: isFormulation(v) ? "kg" : UNIT_OF[v.feed] || "kg" }) },
  { name: "formulationId", label: "Formulation", type: "select", ref: refs.feedFormulations, required: true, showIf: isFormulation },
  { name: "feedName", label: "Feed name", required: true, placeholder: "e.g. Molasses", showIf: (v) => v.feed === "other" },
  { name: "quantity", label: "Quantity given", type: "number", required: true, min: 0 },
  {
    name: "unit", label: "Unit", type: "select", options: "feedUnits", required: true, readOnly: isFormulation,
    help: (v) => (isFormulation(v) ? "A formulation is given in kg" : undefined),
  },
  {
    name: "animals", label: "Animals fed", type: "number", min: 1, step: 1, placeholder: "Counted from the group",
    help: "Left empty, the group's animals (in the dairy) that day are counted",
  },
  { name: "notes", label: "Remarks", type: "textarea" },
];

const fedTo = (r, label) => `${label("herdGroups", r.herdGroup)}${r.dairy ? `, ${label("dairies", r.dairy)}` : ""}`;
const amount = (r, label) => `${number(r.quantity)} ${label("feedUnits", r.unit).toLowerCase()}`;

/** "320 kg · 4 bales": the rows' total in each unit. */
const totalsByUnit = (rows, label) => {
  const byUnit = new Map();
  for (const row of rows) byUnit.set(row.unit, (byUnit.get(row.unit) || 0) + Number(row.quantity));
  return [...byUnit].map(([unit, total]) => `${number(total)} ${label("feedUnits", unit).toLowerCase()}`).join(" · ");
};

export const feedings = {
  resource: "feedings",
  endpoint: "/livestock/feedings",
  title: "Feeding",
  description: "The feed given each day to a group of the herd: one of the farm's formulations, a feed such as napier grass or hay, or another by name. The animals fed are counted from the group, in the dairy, unless entered.",
  singular: "Feeding",
  createLabel: "Record feeding",
  formSize: "md",
  filters: [
    { type: "search", placeholder: "Feed or formulation" },
    { name: "herdGroup", label: "Fed to", options: "herdGroups" },
    { name: "dairy", label: "Dairy", options: "dairies" },
    { name: "feed", label: "Feed", options: "feeds" },
    { type: "dateRange" },
  ],
  defaultQuery: { from: daysAgo(6), to: today() },
  columns: [
    { key: "date", label: "Date", type: "date", className: "whitespace-nowrap" },
    { key: "herdGroup", label: "Fed to", render: (r, ctx) => fedTo(r, ctx.label) },
    { key: "feed", label: "Feed", render: (r, ctx) => feedText(r, ctx.label) },
    { key: "quantity", label: "Quantity", className: "whitespace-nowrap text-right tabular-nums", render: (r, ctx) => amount(r, ctx.label) },
    { key: "animals", label: "Animals", type: "number" },
    { key: "perAnimal", label: "Per animal", className: "whitespace-nowrap text-right tabular-nums", render: (r, ctx) => `${number(Number(r.quantity) / r.animals)} ${ctx.label("feedUnits", r.unit).toLowerCase()}` },
    { key: "notes", label: "Remarks" },
  ],
  footer: (rows, ctx) => rows.length > 0 && <div className="border-t border-slate-100 px-4 py-3 text-right text-sm">Total: <strong>{totalsByUnit(rows, ctx.label)}</strong></div>,
  createFields: feedingFields,
  createInitial: () => ({ date: today(), unit: "kg" }),
  toForm: (row) => ({ ...row, date: inputDate(row.date), quantity: Number(row.quantity) }),
  toPayload: (v) => ({
    date: v.date,
    herdGroup: v.herdGroup,
    dairy: v.dairy,
    feed: v.feed,
    formulationId: isFormulation(v) ? v.formulationId : null,
    feedName: v.feed === "other" ? v.feedName : null,
    quantity: v.quantity,
    unit: isFormulation(v) ? "kg" : v.unit,
    animals: v.animals,
    notes: v.notes,
  }),
};
