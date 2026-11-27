import { ANIMAL_TYPES_BY_SEX, HERD_GROUP_TYPES, optionLabel } from "../../config/catalog.js";
import { badRequest } from "../../lib/http.js";
import { dayText } from "../../lib/periods.js";

// Animal types, and who a vaccination or health record is for: animals
// chosen by tag, or a herd group (the whole herd, the cows in milk, ...).

export const animalBrief = { select: { id: true, tagNumber: true, name: true, sex: true, animalType: true } };

/** A female can be a calf, heifer, lactating or dry cow; a male a calf, steer or breeding bull. */
export const checkAnimalType = (data, existing = {}) => {
  const sex = data.sex ?? existing.sex;
  const type = data.animalType ?? existing.animalType;
  if (!sex || !type || ANIMAL_TYPES_BY_SEX[sex]?.includes(type)) return;
  const typeName = optionLabel("animalTypes", type).toLowerCase();
  if (data.sex !== undefined && data.animalType === undefined) {
    throw badRequest(`Choose the type too: a ${sex} cannot be a ${typeName}`);
  }
  throw badRequest(`A ${sex} cannot be a ${typeName}`);
};

/** With AI the sire is the AI bull, written in the sire details, not a bull on the farm. */
export const checkBreeding = (data, existing = {}) => {
  const merged = { ...existing, ...data };
  if (merged.breedingMethod === "ai" && merged.sireId) {
    throw badRequest("With AI, write the AI bull's name or code in the sire details instead of choosing a bull on the farm");
  }
};

/**
 * The animals in the herd on `date`: they had joined by then (born on the
 * farm, or bought or received) and had not left before it.
 */
export const inHerdOn = (date) => ({
  AND: [
    { OR: [{ status: "active" }, { exitDate: { gt: date } }] },
    {
      OR: [
        { source: "born_on_farm", OR: [{ dateOfBirth: null }, { dateOfBirth: { lte: date } }] },
        { source: { not: "born_on_farm" }, OR: [{ acquiredDate: null }, { acquiredDate: { lte: date } }] },
      ],
    },
  ],
});

/** The animals a herd group is made of, by their type. */
export const groupWhere = (group) => {
  if (group === "whole_herd") return {};
  if (group === "not_in_milk") return { animalType: { not: "lactating" } };
  return { animalType: HERD_GROUP_TYPES[group] };
};

const groupMembers = async (tx, group, date) => {
  const animals = await tx.animal.findMany({ where: { ...inHerdOn(date), ...groupWhere(group) }, select: { id: true } });
  return animals.map((animal) => animal.id);
};

/** The ids sent for animals chosen by tag: a list of distinct ids. */
const animalIdsOf = (value) => {
  if (value === undefined || value === null || value === "") return [];
  if (!Array.isArray(value) || value.some((id) => typeof id !== "string" || !id.trim())) throw badRequest("animalIds must be a list of animal ids");
  return [...new Set(value.map((id) => id.trim()))];
};

/**
 * Links a vaccination or health record (`data`, about to be written) to its
 * animals: the animals chosen by tag (body.animalIds), or for a herd group the
 * group's animals in the herd that day. A group record keeps the animals it
 * was saved with until its group or date changes.
 */
export const linkAnimals = async (tx, data, body, existing) => {
  const group = data.herdGroup !== undefined ? data.herdGroup : existing?.herdGroup ?? null;
  const date = data.date ?? existing?.date;
  const replace = (ids) => ({ ...(existing ? { deleteMany: {} } : {}), create: ids.map((animalId) => ({ animalId })) });

  if (group) {
    const unchanged = existing && existing.herdGroup === group && existing.date.getTime() === date.getTime();
    if (unchanged) return;
    const ids = await groupMembers(tx, group, date);
    if (!ids.length) throw badRequest(`There are no ${optionLabel("herdGroups", group).toLowerCase()} in the herd on ${dayText(date)}`);
    data.animals = replace(ids);
    return;
  }

  // Chosen by tag: left out of a change, the animals stay as they were.
  if (existing && !existing.herdGroup && body.animalIds === undefined) return;
  const ids = animalIdsOf(body.animalIds);
  if (!ids.length) throw badRequest("Choose the animals by tag, or a group such as the whole herd");
  const found = await tx.animal.count({ where: { id: { in: ids } } });
  if (found !== ids.length) throw badRequest("One of the animals chosen is not in the herd register");
  data.animals = replace(ids);
};

/**
 * What a vaccination or health record returns about its animals: those chosen
 * by tag, and how many it covers. A group's animals are counted, not listed
 * (a whole herd would make every list long).
 */
export const animalLinks = (parent) => ({
  animals: {
    where: { [parent]: { is: { herdGroup: null } } },
    select: { animal: animalBrief },
  },
  _count: { select: { animals: true } },
});

/** A feed as the records name it: the formulation's name, "Other" by its name, or the feed on the list. */
export const feedText = (feeding) => {
  if (feeding.feed === "formulation") return feeding.formulation?.name || optionLabel("feeds", "formulation");
  if (feeding.feed === "other") return feeding.feedName || "Other";
  return optionLabel("feeds", feeding.feed);
};

/** Filters on a list of vaccination or health records: ?animalId=, and the search box matching a tag. */
export const animalFilters = (where, query) => {
  const next = { ...where };
  if (query.animalId) next.animals = { some: { animalId: String(query.animalId) } };
  const term = String(query.search || "").trim();
  if (term) next.OR = [...(next.OR || []), { animals: { some: { animal: { tagNumber: { equals: term, mode: "insensitive" } } } } }];
  return next;
};
