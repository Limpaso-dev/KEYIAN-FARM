import { Baby, Droplets } from "lucide-react";
import { currentSession, sessionField } from "./dairies";
import { aboutDx, herdForm, herdPayload, suggestNextVaccination, tag, vaccineText } from "./herd";
import { DxCell, HerdCell, VaccinationsDue } from "./HerdRecords";
import { feedings, formulations } from "./feeds";
import { MilkToSend } from "./MilkOnHand";
import { milkTransfers as transfers, sendMilkFields } from "./milkTransfers";
import { ActionButton } from "../../components/resource/ActionButton";
import { ModulePage } from "../../components/resource/ModulePage";
import { ResourcePage } from "../../components/resource/ResourcePage";
import { KeyFigures } from "../../components/ui/KeyFigures";
import { Badge } from "../../components/ui/ui";
import { useAuth } from "../../context/useAuth";
import { get } from "../../lib/api";
import { daysAgo, inputDate, money, number, today } from "../../lib/format";
import { refs } from "../../lib/refs";
import { useFetch } from "../../lib/useFetch";

const litres = (value) => `${number(value)} L`;
/** Under a year old is a calf. */
const CALF_DAYS = 365;
const ageInDays = (born) => (born ? (Date.now() - new Date(born)) / 86400000 : null);

const isMale = (v) => v.sex === "male";
const isAi = (v) => v.breedingMethod === "ai";
/** Whether a type fits the sex chosen: a female is a calf, heifer, lactating or dry cow; a male a calf, steer or breeding bull. */
const fitsSex = (type, v, meta) => !v.sex || !type || Boolean(meta?.animalTypesBySex?.[v.sex]?.includes(type));

/**
 * How an animal was bred: natural mating (a breeding bull on the farm, or an
 * outside bull) or AI (the AI bull, by name or code). Choosing AI clears the
 * bull on the farm.
 */
const breedingFields = (sireOnFarm) => [
  { name: "breedingMethod", label: "Breeding", type: "select", options: "breedingMethods", placeholder: "Not recorded", onSelect: (_, v) => (isAi(v) ? { sireId: "" } : {}) },
  { name: "sireId", label: sireOnFarm, type: "select", ref: refs.bulls, placeholder: "Not on the farm / not recorded", showIf: (v) => !isAi(v) },
  { name: "sireDetails", label: "AI sire", placeholder: "AI bull name or code", help: "As on the semen straw", showIf: isAi },
  { name: "sireDetails", label: "Outside bull", placeholder: "Name or tag of the bull", help: "When the sire is not a bull on the farm", showIf: (v) => !isAi(v) },
];

const animalFields = [
  { name: "tagNumber", label: "Tag number", required: true },
  { name: "name", label: "Name" },
  // A male is not kept in a dairy: choosing Male clears the dairy and closes it. A type the sex cannot have is cleared.
  {
    name: "sex", label: "Sex", type: "select", options: "animalSex", required: true,
    onSelect: (_, v, meta) => ({ ...(isMale(v) ? { dairy: "" } : {}), ...(fitsSex(v.animalType, v, meta) ? {} : { animalType: "" }) }),
  },
  {
    name: "animalType", label: "Type", type: "select", options: "animalTypes", required: true,
    optionFilter: (option, v, meta) => fitsSex(option.value, v, meta),
    help: (v) => {
      if (!v.sex) return "Choose the sex to see its types";
      if (v.animalType === "calf" && ageInDays(v.dateOfBirth) > CALF_DAYS) return "Over a year old: still a calf?";
      return undefined;
    },
  },
  {
    name: "dairy", label: "Dairy", type: "select", options: "dairies",
    required: (v) => !isMale(v), readOnly: isMale,
    placeholder: "Not for males",
    help: (v) => (isMale(v) ? "Males are not kept in a dairy" : undefined),
  },
  { name: "breed", label: "Breed" },
  { name: "dateOfBirth", label: "DOB", type: "date" },
  { name: "source", label: "Source", type: "select", options: "animalSource" },
  { name: "acquiredDate", label: "Date bought / received", type: "date", help: "When it joined the herd", showIf: (v) => Boolean(v.source) && v.source !== "born_on_farm" },
  { name: "damId", label: "Dam", type: "select", ref: refs.cows, placeholder: "Not recorded" },
  ...breedingFields("Sire"),
  { name: "status", label: "Status", type: "select", options: "animalStatus", onSelect: (_, v) => (v.status && v.status !== "active" && !v.exitDate ? { exitDate: today() } : {}) },
  { name: "exitDate", label: "Date it left the herd", type: "date", required: true, help: "The day it was sold, died or was culled", showIf: (v) => Boolean(v.status) && v.status !== "active" },
  { name: "notes", label: "Notes", type: "textarea" },
];

const animals = {
  resource: "animals",
  endpoint: "/livestock/animals",
  title: "Herd register",
  description: "Each animal's type: calf, heifer, lactating or dry cow, steer or breeding bull. Recording a calving makes the dam a lactating cow; drying her off makes her a dry cow.",
  singular: "Animal",
  createLabel: "Add animal",
  filters: [
    { type: "search", placeholder: "Tag, name, breed" },
    { name: "animalType", label: "Type", options: "animalTypes" },
    { name: "dairy", label: "Dairy", options: "dairies" },
    { name: "sex", label: "Sex", options: "animalSex" },
    { name: "status", label: "Status", options: "animalStatus" },
  ],
  defaultQuery: { status: "active" },
  // One line per animal: the register scrolls sideways on a narrow screen rather than wrapping dates and types.
  columns: [
    { key: "tagNumber", label: "Tag", className: "whitespace-nowrap" },
    { key: "name", label: "Name" },
    { key: "animalType", label: "Type", type: "option:animalTypes", className: "whitespace-nowrap" },
    { key: "dairy", label: "Dairy", className: "whitespace-nowrap", render: (r, ctx) => (r.dairy ? ctx.label("dairies", r.dairy) : <span className="text-slate-400">No dairy</span>) },
    { key: "sex", label: "Sex", type: "option:animalSex" },
    { key: "breed", label: "Breed" },
    { key: "dateOfBirth", label: "DOB", type: "date", className: "whitespace-nowrap" },
    { key: "dam", label: "Dam", className: "whitespace-nowrap", render: (r) => tag(r.dam) },
    { key: "sire", label: "Sire", className: "whitespace-nowrap", render: (r) => tag(r.sire) || r.sireDetails || "" },
    { key: "breedingMethod", label: "Breeding", type: "option:breedingMethods", className: "whitespace-nowrap" },
    { key: "lactationCount", label: "Lactations", type: "number" },
    { key: "status", label: "Status", type: "status:animalStatus" },
  ],
  createFields: animalFields,
  createInitial: () => ({ source: "born_on_farm", status: "active" }),
  toForm: (row) => ({ ...row, dateOfBirth: inputDate(row.dateOfBirth), acquiredDate: inputDate(row.acquiredDate), exitDate: inputDate(row.exitDate) }),
};

// Recording a calving: one calf, or twins (a second calf on the same calving).
const twins = (v) => Boolean(v.twins);
const calvingFields = [
  { name: "damId", label: "Dam", type: "select", ref: refs.cows, required: true },
  { name: "calvingDate", label: "Calving date", type: "date", required: true },
  ...breedingFields("Sire on the farm"),
  { type: "section", name: "calfSection", label: "Calf" },
  { name: "calfTagNumber", label: "Calf tag number", required: true },
  { name: "calfSex", label: "Calf sex", type: "select", options: "animalSex", required: true },
  { name: "calfName", label: "Calf name" },
  { name: "calfBreed", label: "Calf breed", help: "Defaults to the dam's breed" },
  { name: "twins", label: "Twins", type: "checkbox", checkboxLabel: "Twins: two calves were born", span: 2 },
  { type: "section", name: "twinSection", label: "Second calf", help: "Registered with the same dam, sire, breeding, breed and DOB.", showIf: twins },
  { name: "twinTagNumber", label: "Second calf tag number", required: true, showIf: twins },
  { name: "twinSex", label: "Second calf sex", type: "select", options: "animalSex", required: true, showIf: twins },
  { name: "twinName", label: "Second calf name", showIf: twins },
  { name: "notes", label: "Notes", type: "textarea" },
];

const lactations = {
  resource: "lactations",
  endpoint: "/livestock/lactations",
  title: "Calvings and lactations",
  description: "Recording a calving registers the calf (or twins) with its dam and sire and how it was bred, makes the dam a lactating cow and starts her next lactation. A heifer calf joins her dam's dairy; a bull calf is not kept in a dairy. Drying a cow off makes her a dry cow.",
  singular: "Lactation",
  filters: [{ name: "status", label: "Status", options: "lactationStatus" }, { type: "dateRange" }],
  columns: [
    { key: "animal", label: "Cow", render: (r) => tag(r.animal) },
    { key: "lactationNumber", label: "Lactation no.", type: "number" },
    { key: "calvingDate", label: "Calved", type: "date" },
    {
      key: "calf", label: "Calf",
      render: (r) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          <span>{[r.calf, r.twinCalf].filter(Boolean).map((c) => c.tagNumber).join(" and ")}</span>
          {r.twinCalfId && <Badge tone="blue">Twins</Badge>}
        </span>
      ),
    },
    { key: "breeding", label: "Breeding", render: (r, ctx) => (r.calf?.breedingMethod ? ctx.label("breedingMethods", r.calf.breedingMethod) : "") },
    { key: "sire", label: "Sire", render: (r) => tag(r.calf?.sire) || r.calf?.sireDetails || "" },
    { key: "dryOffDate", label: "Dried off", type: "date" },
    { key: "status", label: "Status", type: "status:lactationStatus" },
    { key: "notes", label: "Notes" },
  ],
  editFields: [{ name: "notes", label: "Notes", type: "textarea" }],
  deletable: false,
  actions: [{
    key: "dry", label: "Dry off", allowed: (c) => c.can("lactations", "write"), when: (r) => r.status === "milking",
    path: (r) => `/livestock/lactations/${r.id}/dry-off`, title: (r) => `Dry off ${tag(r.animal)}`,
    fields: [{ name: "dryOffDate", label: "Dry-off date", type: "date", required: true, help: "She becomes a dry cow until she calves again" }], initial: () => ({ dryOffDate: today() }),
  }],
  toolbar: (ctx) => ctx.can("lactations", "write") && (
    <ActionButton label="Record calving" icon={Baby} variant="primary" path="/livestock/calvings" onDone={(r) => ctx.notify(r?.message)} modalSize="md"
      fields={calvingFields}
      initial={{ calvingDate: today(), twins: false }}
      toPayload={(v) => (v.twins ? v : { ...v, twinTagNumber: undefined, twinSex: undefined, twinName: undefined })} />
  ),
};

// Who a vaccination or health record is for: animals chosen by tag (typed, as in the
// book, or ticked), or a group such as the whole herd, whose animals that day are recorded with it.
const herdFields = [
  {
    name: "herdGroup", label: "Cow name / tag", type: "select", options: "herdGroups", placeholder: "Animals chosen by tag", span: 2,
    help: (v) => (v.herdGroup ? "Every animal in this group on the day is recorded with it" : undefined),
  },
  {
    name: "animalIds", label: "Tag numbers", type: "multiselect", ref: refs.animals, required: true, showIf: (v) => !v.herdGroup,
    typedKey: (a) => a.tagNumber, knownRows: (v) => v._animals,
    placeholder: "Tags, e.g. 914, 1013", help: "Type the tag numbers and press Enter, or tick the animals in the list",
  },
];

const vaccinationFields = (ctx) => [
  { name: "date", label: "Date", type: "date", required: true, onSelect: (_, v, meta) => suggestNextVaccination(v, meta) },
  { name: "vaccine", label: "Vaccination type", type: "select", options: "vaccines", required: true, onSelect: (_, v, meta) => suggestNextVaccination(v, meta) },
  { name: "vaccineName", label: "Vaccine name", required: true, placeholder: "e.g. Rabies", showIf: (v) => v.vaccine === "other" },
  ...herdFields,
  { name: "dose", label: "Dosage rate", required: true, placeholder: "e.g. 2 ml per animal" },
  {
    name: "nextDueDate", label: "Next vaccination date", type: "date",
    required: (v) => Boolean(ctx.meta?.vaccineIntervals?.[v.vaccine]),
    help: (v) => {
      const months = ctx.meta?.vaccineIntervals?.[v.vaccine];
      return months ? `Filled in ${months} months on, as ${ctx.label("vaccines", v.vaccine)} is given every ${months} months. Change it if the vet advises otherwise.` : undefined;
    },
  },
  { name: "administeredBy", label: "Given by" },
  { name: "notes", label: "Remarks", type: "textarea", placeholder: "e.g. the vaccine's brand and batch number" },
];

const vaccinations = {
  resource: "vaccinations",
  endpoint: "/livestock/vaccinations",
  title: "Vaccinations",
  description: "Each vaccination's type, dosage rate and next vaccination date, for animals chosen by tag or a group such as the whole herd.",
  singular: "Vaccination",
  createLabel: "Record vaccination",
  formSize: "lg",
  filters: [{ type: "search", placeholder: "Tag number" }, { name: "vaccine", label: "Vaccination type", options: "vaccines" }, { type: "dateRange" }],
  columns: [
    { key: "date", label: "Date", type: "date" },
    { key: "animals", label: "Cow name / tag", render: (r, ctx) => <HerdCell record={r} label={ctx.label} /> },
    { key: "vaccine", label: "Vaccination type", render: (r, ctx) => vaccineText(r, ctx.label) },
    { key: "dose", label: "Dosage rate" },
    { key: "nextDueDate", label: "Next vaccination date", type: "date" },
    { key: "administeredBy", label: "Given by" },
    { key: "notes", label: "Remarks" },
  ],
  createFields: vaccinationFields,
  createInitial: () => ({ date: today(), herdGroup: "", animalIds: [] }),
  toForm: (row) => ({ ...row, date: inputDate(row.date), nextDueDate: inputDate(row.nextDueDate), ...herdForm(row) }),
  toPayload: herdPayload,
};

// As in the health book: the date, the cows, the DX, the treatment, remarks. A disease case
// names the DX from the list ("Other" is written in the details); a treatment names it or
// describes itself; checks, deworming and dipping say what was done or the treatment given.
const healthFields = [
  { name: "date", label: "Date", type: "date", required: true },
  {
    name: "recordType", label: "Type", type: "select", options: "healthRecordTypes", required: true,
    // Deworming, dipping and checks have no outcome to follow; a disease case starts under treatment.
    onSelect: (_, v) => (!aboutDx(v) && v.outcome === "under_treatment" ? { outcome: "not_applicable" } : aboutDx(v) && v.outcome === "not_applicable" ? { outcome: "under_treatment" } : {}),
  },
  ...herdFields,
  { name: "disease", label: "DX (diagnosis)", type: "select", options: "diseases", required: (v) => v.recordType === "disease" },
  { name: "condition", label: "DX details", help: "For Other, write the DX here", required: (v) => v.disease === "other" || (v.recordType === "treatment" && !v.disease), showIf: aboutDx },
  { name: "condition", label: "What was done or checked", required: (v) => v.disease === "other" || !v.treatment, showIf: (v) => !aboutDx(v) },
  { name: "treatment", label: "Treatment", type: "textarea", placeholder: "The drug and dosage, e.g. Penstrep 20 ml" },
  { name: "notes", label: "Remarks", type: "textarea", placeholder: "e.g. close monitor" },
  { name: "outcome", label: "Outcome", type: "select", options: "healthOutcomes" },
  { name: "vet", label: "Vet / officer" },
  { name: "cost", label: "Cost (KES)", type: "number" },
];

const health = {
  resource: "healthRecords",
  endpoint: "/livestock/health-records",
  title: "Health records",
  description: "As in the health book: the date, the cows by tag or a group such as all the herd except the cows in milk, the DX, the treatment and remarks.",
  singular: "Health record",
  createLabel: "Add record",
  formSize: "lg",
  filters: [
    { type: "search", placeholder: "Tag, DX or treatment" },
    { name: "recordType", label: "Type", options: "healthRecordTypes" },
    { name: "disease", label: "DX", options: "diseases" },
    { name: "outcome", label: "Outcome", options: "healthOutcomes" },
    { type: "dateRange" },
  ],
  columns: [
    { key: "date", label: "Date", type: "date" },
    { key: "animals", label: "Cow name / tag", render: (r, ctx) => <HerdCell record={r} label={ctx.label} /> },
    { key: "disease", label: "DX", render: (r, ctx) => <DxCell record={r} label={ctx.label} /> },
    { key: "treatment", label: "Treatment" },
    { key: "notes", label: "Remarks" },
    { key: "outcome", label: "Outcome", type: "status:healthOutcomes" },
  ],
  // The rest of the record, under each line.
  expand: (r, ctx) => (
    <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-3">
      {[["Type", ctx.label("healthRecordTypes", r.recordType)], ["Vet / officer", r.vet || "Not recorded"], ["Cost", money(r.cost)]].map(([term, value]) => (
        <div key={term}><dt className="text-xs font-medium text-slate-500">{term}</dt><dd className="text-slate-800">{value}</dd></div>
      ))}
    </dl>
  ),
  createFields: healthFields,
  createInitial: () => ({ date: today(), recordType: "disease", outcome: "under_treatment", herdGroup: "", animalIds: [] }),
  toForm: (row) => ({ ...row, date: inputDate(row.date), ...herdForm(row) }),
  toPayload: herdPayload,
};

// Bulk milk entry: litres for each cow at the chosen dairy, for one session. Calves and heifers are not milked.
const NOT_MILKED = ["calf", "heifer"];
const milkingCows = (cows, dairy) => (cows || [])
  .filter((c) => c.dairy === dairy && !NOT_MILKED.includes(c.animalType) && !(c.dateOfBirth && ageInDays(c.dateOfBirth) < CALF_DAYS))
  .map((c) => ({ animalId: c.id, cow: tag(c), lactation: c.lactationCount, litres: "" }));

const milkEntryFields = [
  { name: "date", label: "Date", type: "date", required: true, span: "third" },
  {
    name: "dairy", label: "Dairy", type: "select", options: "dairies", required: true, span: "third",
    onSelect: (_, v, meta) => ({ session: currentSession(meta, v.dairy), records: milkingCows(v._cows, v.dairy) }),
  },
  { ...sessionField, span: "third" },
  {
    name: "records", label: "Litres per cow", type: "items", fixedRows: true, help: "The dairy's lactating and dry cows. Leave a cow blank if she was not milked.",
    columns: [
      { name: "cow", label: "Cow", type: "display" },
      { name: "lactation", label: "Lactations", type: "display", width: 90 },
      { name: "litres", label: "Litres", type: "number", width: 140 },
    ],
    total: (row) => row.litres,
    formatTotal: litres,
  },
];

const MilkTotals = () => {
  const { label } = useAuth();
  const { data } = useFetch("/livestock/milk-records/daily", { from: daysAgo(6), to: today() });
  const rows = data || [];
  const todayRows = rows.filter((r) => String(r.date).slice(0, 10) === today());
  const total = todayRows.reduce((s, r) => s + r.litres, 0);
  const sent = todayRows.reduce((s, r) => s + r.sentToMva, 0);
  const dairies = [...new Set(todayRows.map((r) => r.dairy))].sort();
  const perDairy = dairies.map((d) => `${label("dairies", d)} ${litres(todayRows.filter((r) => r.dairy === d).reduce((s, r) => s + r.litres, 0))}`).join(" · ");
  return (
    <KeyFigures
      items={[
        { label: "Milk today", value: litres(total), hint: perDairy || undefined },
        { label: "Sent to MVA today", value: litres(sent) },
        { label: "Not yet sent", value: litres(total - sent), tone: total - sent > 0 ? "warn" : undefined },
        { label: "Last 7 days", value: litres(rows.reduce((s, r) => s + r.litres, 0)) },
      ]}
    />
  );
};

const milkRecords = {
  resource: "milkRecords",
  endpoint: "/livestock/milk-records",
  title: "Milk records",
  description: "Milk is measured in litres. Dairy A milks in the morning and evening; Dairy C also at midday.",
  singular: "Milk record",
  defaultQuery: { from: today(), to: today() },
  filters: [{ name: "dairy", label: "Dairy", options: "dairies" }, { name: "session", label: "Session", options: "milkSessions" }, { type: "dateRange" }],
  columns: [
    { key: "date", label: "Date", type: "date" },
    { key: "dairy", label: "Dairy", type: "option:dairies" },
    { key: "session", label: "Session", type: "option:milkSessions" },
    { key: "animal", label: "Cow", render: (r) => tag(r.animal) },
    { key: "litres", label: "Litres", type: "number" },
  ],
  editFields: [{ name: "litres", label: "Litres", type: "number", required: true }],
  footer: (rows) => rows.length > 0 && <div className="border-t border-slate-100 px-4 py-3 text-right text-sm">Total: <strong>{litres(rows.reduce((s, r) => s + Number(r.litres), 0))}</strong></div>,
  toolbar: (ctx) => ctx.can("milkRecords", "write") && (
    <ActionButton label="Record milking" icon={Droplets} variant="primary" path="/livestock/milk-records" modalSize="lg" onDone={(r) => ctx.notify(r?.message)}
      fields={milkEntryFields}
      initial={async () => {
        const cows = await get("/livestock/animals", { status: "active", sex: "female" });
        // With every cow at one dairy, start there.
        const held = [...new Set(cows.map((c) => c.dairy))];
        const dairy = held.length === 1 ? held[0] : "";
        return { date: today(), dairy, session: dairy ? currentSession(ctx.meta, dairy) : "", _cows: cows, records: milkingCows(cows, dairy) };
      }}
      toPayload={(v) => ({ date: v.date, dairy: v.dairy, session: v.session, records: v.records.filter((r) => r.litres !== "" && Number(r.litres) > 0).map((r) => ({ animalId: r.animalId, litres: r.litres })) })} />
  ),
};

const LivestockPage = () => (
  <ModulePage
    sections={{
      herd: () => <ResourcePage config={animals} />,
      lactations: () => <ResourcePage config={lactations} />,
      vaccinations: () => <ResourcePage config={vaccinations} header={() => <VaccinationsDue />} />,
      health: () => <ResourcePage config={health} />,
      feeding: () => <ResourcePage config={feedings} />,
      formulations: () => <ResourcePage config={formulations} />,
      milk: () => <ResourcePage config={milkRecords} header={() => <MilkTotals />} />,
      transfers: () => <ResourcePage config={transfers} header={(ctx) => <MilkToSend ctx={ctx} sendFields={sendMilkFields} />} />,
    }}
  />
);

export default LivestockPage;
