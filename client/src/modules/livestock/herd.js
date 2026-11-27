// Animals as the livestock records show them, and who a vaccination or health
// record is for: animals chosen by tag, or a group such as the whole herd.

/** "914 - Daisy" */
export const tag = (animal) => (animal ? `${animal.tagNumber}${animal.name ? ` - ${animal.name}` : ""}` : "");

const byTag = (a, b) => String(a.tagNumber).localeCompare(String(b.tagNumber), undefined, { numeric: true });

/** The animals a record lists (those chosen by tag), in tag order. A group's animals are counted, not listed. */
export const linkedAnimals = (record) => (record?.animals || []).map((link) => link.animal).filter(Boolean).sort(byTag);

/** How many animals a record covers; on the list of those due, how many are still due. */
export const animalCount = (record) => record?.animalsDue ?? record?._count?.animals ?? linkedAnimals(record).length;

/** Who a record is for, on one line: "Whole herd", "914 - Daisy", or "914, 1013, 1016". */
export const herdText = (record, label) => {
  if (record.herdGroup) return label("herdGroups", record.herdGroup);
  const animals = linkedAnimals(record);
  return animals.length === 1 ? tag(animals[0]) : animals.map((a) => a.tagNumber).join(", ");
};

/** The vaccination type, an "Other" by its name. */
export const vaccineText = (record, label) => (record.vaccine === "other" ? record.vaccineName || "Other" : label("vaccines", record.vaccine));

/** A feed as the records name it: the formulation's name, "Other" by its name, or the feed on the list. */
export const feedText = (record, label) => {
  if (record.feed === "formulation") return record.formulation?.name || label("feeds", "formulation");
  if (record.feed === "other") return record.feedName || "Other";
  return label("feeds", record.feed);
};

/** A formulation's batch in kg: its ingredients added up. */
export const batchKg = (lines) => (lines || []).reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);

/** An ingredient's share of the batch, "35%". */
export const shareOf = (quantity, total) => (total > 0 && Number(quantity) > 0 ? `${(Math.round((Number(quantity) / total) * 1000) / 10).toLocaleString("en-KE")}%` : "");

/** Health record types about a DX; the others (checks, deworming, dipping) say what was done. */
export const aboutDx = (values) => ["disease", "treatment"].includes(values.recordType);

/** The DX column of the health book: the disease, then its details ("Other" is named in the details). */
export const dxText = (record, label) => {
  const named = record.disease && record.disease !== "other" ? label("diseases", record.disease) : "";
  return [named, record.condition].filter(Boolean).join(" - ");
};

/** "YYYY-MM-DD" and whole months later, on the same day of the month (or the month's last day). */
export const addMonths = (day, months) => {
  const [year, month, date] = day.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date, last));
  return target.toISOString().slice(0, 10);
};

/**
 * Fills in the next vaccination date from how often the type is given (FMD
 * every 6 months ...), while the date is empty or still the one filled in
 * before, so a date typed by hand is kept.
 */
export const suggestNextVaccination = (values, meta) => {
  const months = meta?.vaccineIntervals?.[values.vaccine];
  const untouched = !values.nextDueDate || values.nextDueDate === values._suggested;
  if (!untouched) return {};
  const next = months && /^\d{4}-\d{2}-\d{2}$/.test(values.date || "") ? addMonths(values.date, months) : "";
  return { nextDueDate: next, _suggested: next };
};

/** For a form: who a record is for, as its group and the animals chosen by tag. */
export const herdForm = (record) => ({
  herdGroup: record.herdGroup || "",
  animalIds: linkedAnimals(record).map((a) => a.id),
  _animals: linkedAnimals(record),
});

/** For saving: the animals chosen by tag only when no group is chosen; what the list showed is left out. */
export const herdPayload = (values) => {
  const payload = { ...values, animalIds: values.herdGroup ? undefined : values.animalIds };
  for (const key of ["animals", "_count", "_animals", "_suggested"]) delete payload[key];
  return payload;
};
