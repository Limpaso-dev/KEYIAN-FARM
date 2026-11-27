import express from "express";
import prisma from "../../config/prisma.js";
import { DAIRY_SESSIONS, DISEASE_RECORD_TYPES, optionLabel, RAW_MILK, VACCINE_INTERVAL_MONTHS } from "../../config/catalog.js";
import { allow } from "../../middleware/auth.js";
import { audit } from "../../lib/audit.js";
import { crud, dateRange, inTransaction } from "../../lib/crud.js";
import { badRequest, conflict, notFound, ok } from "../../lib/http.js";
import { nextNumber } from "../../lib/numbers.js";
import { addDays, nairobiToday } from "../../lib/periods.js";
import { moveStock, productByCode } from "../../lib/stock.js";
import { parseBody, parseItems, round2 } from "../../lib/validate.js";
import { animalBrief, animalFilters, animalLinks, checkAnimalType, checkBreeding, linkAnimals } from "./herd.js";
import feedsRouter from "./feeds.js";

const router = express.Router();
/** A calf with how it was bred and its sire, for the calvings list. */
const calfBrief = { select: { ...animalBrief.select, breedingMethod: true, sireDetails: true, sire: { select: { tagNumber: true, name: true } } } };
const lactationInclude = { animal: animalBrief, calf: calfBrief, twinCalf: calfBrief };

/** Dairy A milks in the morning and evening; Dairy C also at midday. */
const checkSession = (dairy, session) => {
  if (!DAIRY_SESSIONS[dairy]?.includes(session)) {
    throw badRequest(`${optionLabel("dairies", dairy)} has no ${optionLabel("milkSessions", session).toLowerCase()} milking`);
  }
};

// ---------------------------------------------------------------------
// Animals
// ---------------------------------------------------------------------
const checkParents = async (tx, data, selfId) => {
  if (data.damId) {
    if (data.damId === selfId) throw badRequest("An animal cannot be its own dam");
    const dam = await tx.animal.findUnique({ where: { id: data.damId } });
    if (!dam || dam.sex !== "female") throw badRequest("The dam must be a registered female animal");
  }
  if (data.sireId) {
    if (data.sireId === selfId) throw badRequest("An animal cannot be its own sire");
    const sire = await tx.animal.findUnique({ where: { id: data.sireId } });
    if (!sire || sire.sex !== "male") throw badRequest("The sire must be a registered male animal");
  }
};

/**
 * The dates the herd report counts by: when a bought or donated animal
 * joined, and when an animal left (sold, died, culled; today if not given).
 * An active animal has not left; one born on the farm joined when born.
 */
const herdDates = (data, existing = {}) => {
  // Left blank, status and source keep their value (or the default: active, born on the farm).
  for (const key of ["status", "source"]) if (data[key] === null) delete data[key];
  const merged = { ...existing, ...data };
  if (merged.status === "active") {
    if (merged.exitDate) data.exitDate = null;
  } else if (!merged.exitDate) {
    data.exitDate = nairobiToday();
  }
  if (merged.source === "born_on_farm" && merged.acquiredDate) data.acquiredDate = null;
  const final = { ...existing, ...data };
  if (final.dateOfBirth && final.exitDate && final.exitDate < final.dateOfBirth) throw badRequest("The date it left the herd is before it was born");
  if (final.dateOfBirth && final.acquiredDate && final.acquiredDate < final.dateOfBirth) throw badRequest("The date it was bought or received is before it was born");
  if (final.acquiredDate && final.exitDate && final.exitDate < final.acquiredDate) throw badRequest("The date it left the herd is before it joined");
};

/** A female is kept (and milked) at a dairy; a male is not kept in a dairy. */
const placeInDairy = (data, existing = {}) => {
  const sex = data.sex ?? existing.sex;
  if (sex === "male") {
    data.dairy = null;
    return;
  }
  const dairy = data.dairy !== undefined ? data.dairy : existing.dairy;
  if (!dairy) throw badRequest("Choose the dairy she is kept at");
};

// ---------------------------------------------------------------------
// What is left of a milking to send to MVA: the litres recorded for it
// less what was already sent. Recording and sending take the same lock, so
// two clerks cannot send the same milk at once.
// ---------------------------------------------------------------------
const litresText = (litres) => `${Number(litres.toFixed(2))} L`;
const milkingName = ({ date, dairy, session }) =>
  `${optionLabel("dairies", dairy)} ${optionLabel("milkSessions", session).toLowerCase()} milking of ${date.toISOString().slice(0, 10)}`;

const lockMilking = (tx, { date, dairy, session }) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`milking:${date.toISOString().slice(0, 10)}:${dairy}:${session}`}))`;

const milkingTotals = async (tx, milking, { exceptTransfer } = {}) => {
  const { date, dairy, session } = milking;
  const [recorded, sent] = await Promise.all([
    tx.milkRecord.aggregate({ where: { date, dairy, session }, _sum: { litres: true } }),
    tx.milkTransfer.aggregate({ where: { date, dairy, session, ...(exceptTransfer && { id: { not: exceptTransfer } }) }, _sum: { litres: true } }),
  ]);
  const recordedLitres = Number(recorded._sum.litres || 0);
  const sentLitres = Number(sent._sum.litres || 0);
  return { recorded: recordedLitres, sent: sentLitres, left: round2(recordedLitres - sentLitres) };
};

/** Milk can be sent only from what was recorded at that milking and not sent yet. */
const checkMilkToSend = async (tx, milking, litres, options) => {
  const { recorded, sent, left } = await milkingTotals(tx, milking, options);
  if (litres <= left + 0.001) return;
  if (!recorded) throw badRequest(`No milk is recorded for the ${milkingName(milking)}. Record the milking first.`);
  throw badRequest(`Only ${litresText(Math.max(left, 0))} of the ${milkingName(milking)} is left to send (${litresText(recorded)} recorded, ${litresText(sent)} already sent).`);
};

/**
 * A milking's records cannot drop below what was already sent from it to
 * MVA. `change`: the litres about to be added to its records (less than
 * zero when taken off), or 0 once saved, with `before` the total before the
 * save. Raising the records is always allowed, even for milk sent before
 * this rule, when more could be sent than was recorded.
 */
const checkMilkStillCovers = async (tx, milking, change = 0, before = null) => {
  if (change > 0) return;
  const { recorded, sent } = await milkingTotals(tx, milking);
  const after = round2(recorded + change);
  if (after + 0.001 >= sent) return;
  if (before !== null && after + 0.001 >= before) return;
  throw conflict(`${litresText(sent)} of the ${milkingName(milking)} has already been sent to MVA, so the milk recorded for it cannot go down to ${litresText(after)}. Change the transfer first.`);
};

router.use("/animals", crud({
  resource: "animals",
  model: "animal",
  fields: {
    tagNumber: "string!",
    name: "string",
    breed: "string",
    sex: "option:animalSex!",
    animalType: "option:animalTypes!",
    dairy: "option:dairies",
    dateOfBirth: "date",
    source: "option:animalSource",
    acquiredDate: "date",
    damId: "id",
    sireId: "id",
    sireDetails: "string",
    breedingMethod: "option:breedingMethods",
    status: "option:animalStatus",
    exitDate: "date",
    notes: "text",
  },
  include: { dam: animalBrief, sire: animalBrief },
  search: ["tagNumber", "name", "breed"],
  filters: ["sex", "status", "breed", "dairy", "animalType", "breedingMethod"],
  orderBy: { tagNumber: "asc" },
  prepare: async (data, { tx, existing }) => {
    checkAnimalType(data, existing);
    checkBreeding(data, existing);
    await checkParents(tx, data, existing?.id);
    placeInDairy(data, existing);
    herdDates(data, existing || { status: "active", source: "born_on_farm" });
  },
  beforeDelete: async (animal, { tx }) => {
    const [milk, lactations, calves, vaccinations, health] = await Promise.all([
      tx.milkRecord.count({ where: { animalId: animal.id } }),
      tx.lactation.count({ where: { animalId: animal.id } }),
      tx.animal.count({ where: { OR: [{ damId: animal.id }, { sireId: animal.id }] } }),
      tx.vaccinationAnimal.count({ where: { animalId: animal.id } }),
      tx.healthRecordAnimal.count({ where: { animalId: animal.id } }),
    ]);
    if (milk || lactations || calves || vaccinations || health) throw conflict("This animal has history. Change its status (sold, dead, culled) instead of deleting it.");
  },
}));

// ---------------------------------------------------------------------
// Calving: registers the calf (or twins) with the dam and sire, in the
// dam's dairy (a heifer calf; a bull calf has none), and opens the dam's
// next lactation: she is a lactating cow, and the calf a calf.
// ---------------------------------------------------------------------
router.post("/calvings", allow("lactations", "write"), async (req, res) => {
  const data = parseBody({
    damId: "id!",
    breedingMethod: "option:breedingMethods",
    sireId: "id",
    sireDetails: "string",
    calvingDate: "date!",
    calfTagNumber: "string!",
    calfName: "string",
    calfSex: "option:animalSex!",
    calfBreed: "string",
    twins: "bool",
    twinTagNumber: "string",
    twinName: "string",
    twinSex: "option:animalSex",
    notes: "text",
  }, req.body);
  if (data.twins) {
    if (!data.twinTagNumber || !data.twinSex) throw badRequest("Enter the second calf's tag number and sex");
    if (data.twinTagNumber.toLowerCase() === data.calfTagNumber.toLowerCase()) throw badRequest("The twins need different tag numbers");
  }
  checkBreeding(data);
  const result = await inTransaction(async (tx) => {
    await checkParents(tx, data);
    const dam = await tx.animal.findUnique({ where: { id: data.damId } });
    if (dam.status !== "active") throw conflict("The dam is not an active animal");
    const tags = data.twins ? [data.calfTagNumber, data.twinTagNumber] : [data.calfTagNumber];
    const taken = await tx.animal.findFirst({ where: { OR: tags.map((tag) => ({ tagNumber: { equals: tag, mode: "insensitive" } })) } });
    if (taken) throw conflict(`Tag ${taken.tagNumber} is already in the herd register`);

    await tx.lactation.updateMany({ where: { animalId: dam.id, status: "milking" }, data: { status: "dry", dryOffDate: data.calvingDate } });
    const born = (tagNumber, name, sex) => tx.animal.create({
      data: {
        tagNumber,
        name,
        sex,
        animalType: "calf",
        breed: data.calfBreed || dam.breed,
        // A heifer calf stays in her dam's dairy; a bull calf is not kept in a dairy.
        dairy: sex === "female" ? dam.dairy : null,
        dateOfBirth: data.calvingDate,
        source: "born_on_farm",
        damId: dam.id,
        sireId: data.sireId,
        sireDetails: data.sireDetails,
        breedingMethod: data.breedingMethod,
      },
    });
    const calf = await born(data.calfTagNumber, data.calfName, data.calfSex);
    const twin = data.twins ? await born(data.twinTagNumber, data.twinName, data.twinSex) : null;
    const lactation = await tx.lactation.create({
      data: {
        animalId: dam.id,
        lactationNumber: dam.lactationCount + 1,
        calvingDate: data.calvingDate,
        calfId: calf.id,
        twinCalfId: twin?.id ?? null,
        notes: data.notes,
      },
    });
    await tx.animal.update({ where: { id: dam.id }, data: { lactationCount: dam.lactationCount + 1, animalType: "lactating" } });
    await audit(tx, { user: req.user, action: "calving", entity: "animal", entityId: dam.id, after: { calf, twin, lactation } });
    return { calf, twin, lactation };
  });
  const message = result.twin
    ? `Twins registered: ${result.calf.tagNumber} and ${result.twin.tagNumber}`
    : `Calf ${result.calf.tagNumber} registered`;
  ok(res, result, 201, { message });
});

const lactationRouter = express.Router();
// Dried off, the cow is a dry cow until she calves again.
lactationRouter.post("/:id/dry-off", allow("lactations", "write"), async (req, res) => {
  const { dryOffDate } = parseBody({ dryOffDate: "date!" }, req.body);
  const updated = await inTransaction(async (tx) => {
    const lactation = await tx.lactation.findUnique({ where: { id: req.params.id } });
    if (!lactation) throw notFound("Lactation");
    if (lactation.status !== "milking") throw conflict("This lactation has already ended");
    if (dryOffDate < lactation.calvingDate) throw badRequest("Dry-off date is before the calving date");
    await tx.animal.update({ where: { id: lactation.animalId }, data: { animalType: "dry" } });
    const dried = await tx.lactation.update({ where: { id: lactation.id }, data: { status: "dry", dryOffDate }, include: lactationInclude });
    await audit(tx, { user: req.user, action: "dry_off", entity: "lactation", entityId: lactation.id });
    return dried;
  });
  ok(res, updated);
});
router.use("/lactations", crud({
  router: lactationRouter,
  resource: "lactations",
  model: "lactation",
  fields: {},
  updateFields: { notes: "text" },
  include: lactationInclude,
  dateField: "calvingDate",
  filters: ["animalId", "status"],
  orderBy: { calvingDate: "desc" },
  create: false,
  remove: false,
}));

// ---------------------------------------------------------------------
// Vaccinations and health, each for animals chosen by tag or for a herd
// group such as the whole herd (see ./herd.js).
// ---------------------------------------------------------------------

/**
 * A vaccination names its type ("Other" by name), the dosage rate and, for a
 * type given again every so often, the next vaccination date.
 */
const checkVaccination = (data, existing = {}) => {
  const merged = { ...existing, ...data };
  if (merged.vaccine === "other") {
    if (!merged.vaccineName) throw badRequest("Write the name of the vaccine");
  } else if (merged.vaccineName) {
    data.vaccineName = null;
  }
  if (!merged.dose) throw badRequest("Enter the dosage rate, such as 2 ml per animal");
  if (!merged.nextDueDate && VACCINE_INTERVAL_MONTHS[merged.vaccine]) throw badRequest("Enter the next vaccination date");
  if (merged.nextDueDate && merged.nextDueDate <= merged.date) throw badRequest("The next vaccination date must be after the vaccination date");
};

router.use("/vaccinations", crud({
  resource: "vaccinations",
  model: "vaccination",
  fields: {
    herdGroup: "option:herdGroups",
    vaccine: "option:vaccines!",
    vaccineName: "string",
    date: "date!",
    dose: "string",
    nextDueDate: "date",
    administeredBy: "string",
    notes: "text",
  },
  include: animalLinks("vaccination"),
  dateField: "date",
  filters: ["vaccine", "herdGroup"],
  search: ["vaccineName", "notes"],
  listWhere: animalFilters,
  orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  prepare: async (data, { req, tx, existing }) => {
    checkVaccination(data, existing);
    await linkAnimals(tx, data, req.body, existing);
  },
}));

const sameVaccine = (a, b) => a.vaccine === b.vaccine
  && (a.vaccine !== "other" || (a.vaccineName || "").trim().toLowerCase() === (b.vaccineName || "").trim().toLowerCase());

/**
 * Vaccinations whose next date falls within ?days= (14 by default), or has
 * passed, for animals still in the herd that have not had the same type of
 * vaccination since. animalsDue counts them; animals chosen by tag are listed.
 */
router.get("/vaccinations-due", allow("vaccinations", "read"), async (req, res) => {
  const days = Math.min(Math.max(Number(req.query.days) || 14, 0), 180);
  const due = await prisma.vaccination.findMany({
    where: { nextDueDate: { not: null, lt: addDays(nairobiToday(), days + 1) } },
    include: { animals: { select: { animalId: true, animal: { select: { ...animalBrief.select, status: true } } } } },
    orderBy: [{ nextDueDate: "asc" }, { date: "asc" }],
  });
  if (!due.length) return ok(res, []);
  const since = new Date(Math.min(...due.map((v) => v.date.getTime())));
  const later = await prisma.vaccination.findMany({
    where: { date: { gt: since }, vaccine: { in: [...new Set(due.map((v) => v.vaccine))] } },
    select: { vaccine: true, vaccineName: true, date: true, animals: { select: { animalId: true } } },
  });
  const rows = due.flatMap(({ animals, ...vaccination }) => {
    const again = new Set(later.filter((l) => l.date > vaccination.date && sameVaccine(l, vaccination)).flatMap((l) => l.animals.map((a) => a.animalId)));
    const waiting = animals.filter((link) => link.animal.status === "active" && !again.has(link.animalId));
    if (!waiting.length) return [];
    return [{
      ...vaccination,
      animalsDue: waiting.length,
      animals: vaccination.herdGroup ? [] : waiting.map((link) => ({ animal: link.animal })),
    }];
  });
  return ok(res, rows);
});

/**
 * As in the health book: the DX, the treatment, remarks. A disease case names
 * the DX from the list; a treatment names it or describes the treatment;
 * "Other" is written in the details. Herd checks, deworming and dipping say
 * what was done or checked, or give the treatment, and may name a DX too.
 */
const checkHealth = (data, existing = {}) => {
  const merged = { ...existing, ...data };
  if (merged.recordType === "disease" && !merged.disease) throw badRequest("Choose the DX (diagnosis)");
  if (merged.disease === "other" && !merged.condition) throw badRequest("Write the DX in the details");
  if (merged.recordType === "treatment" && !merged.disease && !merged.condition) throw badRequest("Choose the DX treated, or describe the treatment");
  if (!DISEASE_RECORD_TYPES.includes(merged.recordType) && !merged.condition && !merged.treatment) throw badRequest("Say what was done or checked, or the treatment given");
};

router.use("/health-records", crud({
  resource: "healthRecords",
  model: "healthRecord",
  fields: {
    herdGroup: "option:herdGroups",
    recordType: "option:healthRecordTypes!",
    date: "date!",
    disease: "option:diseases",
    condition: "string",
    treatment: "text",
    vet: "string",
    cost: "decimal",
    outcome: "option:healthOutcomes",
    notes: "text",
  },
  include: animalLinks("healthRecord"),
  dateField: "date",
  filters: ["recordType", "outcome", "disease", "herdGroup"],
  search: ["condition", "treatment", "notes"],
  listWhere: animalFilters,
  orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  prepare: async (data, { req, tx, existing }) => {
    checkHealth(data, existing);
    await linkAnimals(tx, data, req.body, existing);
  },
}));

// ---------------------------------------------------------------------
// Milk records: litres per cow per session, entered in bulk for one
// dairy's milking.
// ---------------------------------------------------------------------
const milkRouter = express.Router();
milkRouter.post("/", allow("milkRecords", "write"), async (req, res) => {
  const { date, dairy, session } = parseBody({ date: "date!", dairy: "option:dairies!", session: "option:milkSessions!" }, req.body);
  checkSession(dairy, session);
  const lines = parseItems(req.body.records, { animalId: "id!", litres: "decimal!" }, { label: "milk records" })
    .filter((line) => line.litres > 0);
  if (!lines.length) throw badRequest("Enter the litres for at least one cow");
  const result = await inTransaction(async (tx) => {
    await lockMilking(tx, { date, dairy, session });
    const { recorded: before } = await milkingTotals(tx, { date, dairy, session });
    const ids = [...new Set(lines.map((line) => line.animalId))];
    if (ids.length !== lines.length) throw badRequest("Each cow can appear only once per session");
    const cows = await tx.animal.findMany({ where: { id: { in: ids }, sex: "female", status: "active", dairy } });
    if (cows.length !== ids.length) throw badRequest(`Milk can only be recorded for active cows at ${optionLabel("dairies", dairy)}`);
    const saved = [];
    for (const line of lines) {
      saved.push(await tx.milkRecord.upsert({
        where: { animalId_date_session: { animalId: line.animalId, date, session } },
        create: { animalId: line.animalId, date, dairy, session, litres: line.litres },
        update: { litres: line.litres, dairy },
      }));
    }
    // Measuring a cow again can lower the milking's total, but not below what went to MVA.
    await checkMilkStillCovers(tx, { date, dairy, session }, 0, before);
    await audit(tx, { user: req.user, action: "record_milk", entity: "milkRecord", metadata: { date, dairy, session, cows: saved.length } });
    return saved;
  });
  ok(res, result, 201, { message: `Saved milk for ${result.length} cow(s)` });
});

// Daily totals by dairy and session, plus what was already sent to MVA.
milkRouter.get("/daily", allow("milkRecords", "read"), async (req, res) => {
  const where = dateRange("date", req.query);
  const records = await prisma.milkRecord.groupBy({ by: ["date", "dairy", "session"], where, _sum: { litres: true }, _count: true, orderBy: { date: "desc" } });
  const transfers = await prisma.milkTransfer.groupBy({ by: ["date", "dairy", "session"], where, _sum: { litres: true } });
  const keyOf = (row) => `${row.date.toISOString()}|${row.dairy}|${row.session}`;
  const sent = new Map(transfers.map((row) => [keyOf(row), Number(row._sum.litres || 0)]));
  ok(res, records.map((row) => ({
    date: row.date,
    dairy: row.dairy,
    session: row.session,
    cows: row._count,
    litres: Number(row._sum.litres || 0),
    sentToMva: sent.get(keyOf(row)) || 0,
  })));
});

router.use("/milk-records", crud({
  router: milkRouter,
  resource: "milkRecords",
  model: "milkRecord",
  fields: {},
  updateFields: { litres: "decimal!" },
  include: { animal: animalBrief },
  dateField: "date",
  filters: ["animalId", "session", "dairy"],
  orderBy: [{ date: "desc" }, { dairy: "asc" }, { session: "asc" }],
  create: false,
  // A milking's records cannot drop below what was sent from it to MVA.
  prepare: async (data, { tx, existing }) => {
    if (data.litres === undefined) return;
    await lockMilking(tx, existing);
    await checkMilkStillCovers(tx, existing, data.litres - Number(existing.litres));
  },
  beforeDelete: async (record, { tx }) => {
    await lockMilking(tx, record);
    await checkMilkStillCovers(tx, record, -Number(record.litres));
  },
}));

// ---------------------------------------------------------------------
// Milk transfers to MVA, in litres. Livestock sends; MVA confirms what
// arrived, and only then does the milk enter MVA's raw milk stock.
// ---------------------------------------------------------------------
const transferRouter = express.Router();
transferRouter.post("/", allow("milkTransfers", "write"), async (req, res) => {
  const data = parseBody({ date: "date!", dairy: "option:dairies!", session: "option:milkSessions!", litres: "decimal!", notes: "text" }, req.body);
  checkSession(data.dairy, data.session);
  if (!(data.litres > 0)) throw badRequest("The litres sent must be more than zero");
  const transfer = await inTransaction(async (tx) => {
    await lockMilking(tx, data);
    await checkMilkToSend(tx, data, data.litres);
    const created = await tx.milkTransfer.create({
      data: { ...data, transferNumber: await nextNumber(tx, "MTR", data.date) },
    });
    await audit(tx, { user: req.user, action: "create", entity: "milkTransfer", entityId: created.id, after: created });
    return created;
  });
  ok(res, transfer, 201);
});

transferRouter.post("/:id/receive", allow("milkTransfers", "receive"), async (req, res) => {
  const { receivedLitres, notes } = parseBody({ receivedLitres: "decimal!", notes: "text" }, req.body);
  const transfer = await inTransaction(async (tx) => {
    const existing = await tx.milkTransfer.findUnique({ where: { id: req.params.id } });
    if (!existing) throw notFound("Milk transfer");
    if (existing.status !== "sent") throw conflict("This transfer has already been received");
    if (receivedLitres > Number(existing.litres)) throw badRequest("The litres received cannot be more than the litres sent");
    const rawMilk = await productByCode(tx, RAW_MILK);
    const updated = await tx.milkTransfer.update({
      where: { id: existing.id },
      data: {
        status: "received",
        receivedLitres,
        receivedAt: new Date(),
        receivedById: req.user.id,
        notes: [existing.notes, notes].filter(Boolean).join(" | ") || null,
      },
    });
    await moveStock(tx, {
      productId: rawMilk.id,
      location: "mva",
      quantity: receivedLitres,
      movementType: "livestock_transfer",
      referenceType: "milkTransfer",
      referenceId: existing.id,
      date: existing.date,
      notes: `From Livestock ${existing.transferNumber}`,
    });
    await audit(tx, { user: req.user, action: "receive", entity: "milkTransfer", entityId: existing.id, before: existing, after: updated });
    return updated;
  });
  ok(res, transfer);
});

router.use("/milk-transfers", crud({
  router: transferRouter,
  resource: "milkTransfers",
  model: "milkTransfer",
  fields: {},
  updateFields: { dairy: "option:dairies!", session: "option:milkSessions!", litres: "decimal!", notes: "text" },
  dateField: "date",
  filters: ["status", "session", "dairy"],
  orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  create: false,
  prepare: async (data, { tx, existing }) => {
    if (existing.status !== "sent") throw conflict("A received transfer cannot be changed");
    if (data.litres !== undefined && !(data.litres > 0)) throw badRequest("The litres sent must be more than zero");
    const merged = { ...existing, ...data };
    checkSession(merged.dairy, merged.session);
    // Sending more, or from another milking: what it sends must still be there, not counting
    // what this transfer already took. (Notes, or less milk, can always be changed - even on
    // a transfer from before this rule, sent without the milking recorded.)
    const sameMilking = merged.dairy === existing.dairy && merged.session === existing.session;
    if (sameMilking && Number(merged.litres) <= Number(existing.litres)) return;
    await lockMilking(tx, merged);
    await checkMilkToSend(tx, merged, Number(merged.litres), { exceptTransfer: existing.id });
  },
  beforeDelete: (transfer) => {
    if (transfer.status !== "sent") throw conflict("A received transfer cannot be deleted");
  },
}));

// Feed formulations, the feed given each day, and the herd today for the dashboard.
router.use(feedsRouter);

export default router;
