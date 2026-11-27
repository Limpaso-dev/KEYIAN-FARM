-- Livestock as the farm keeps its books:
--   * every animal has a type: calf, heifer, lactating cow, dry cow, steer or
--     breeding bull;
--   * how an animal was bred: natural mating or AI;
--   * a vaccination or health record is for one animal, several chosen by
--     tag, or a group such as the whole herd; the animals it covered are
--     linked to it;
--   * a vaccination type not on the list is "Other", with its name.

-- Animals: the type, worked out from the records. Under a year old, a calf.
ALTER TABLE "Animal" ADD COLUMN     "animalType" TEXT,
ADD COLUMN     "breedingMethod" TEXT;

UPDATE "Animal" SET "animalType" = 'calf' WHERE "dateOfBirth" >= CURRENT_DATE - 365;

-- A male over a year: a breeding bull (a steer is changed by hand).
UPDATE "Animal" SET "animalType" = 'breeding_bull' WHERE "animalType" IS NULL AND "sex" = 'male';

-- A cow by her latest calving: still milking, a lactating cow; dried off, a dry cow.
UPDATE "Animal" a SET "animalType" = CASE WHEN l."status" = 'milking' THEN 'lactating' ELSE 'dry' END
FROM (SELECT DISTINCT ON ("animalId") "animalId", "status" FROM "Lactation" ORDER BY "animalId", "calvingDate" DESC) l
WHERE a."animalType" IS NULL AND l."animalId" = a."id";

-- No calving on record: milked in the last 30 days, lactating (a gap in the milk
-- records is more likely than a dry-off); milked before, dry; never milked, a heifer.
UPDATE "Animal" a SET "animalType" = CASE WHEN m."lastMilked" >= CURRENT_DATE - 30 THEN 'lactating' ELSE 'dry' END
FROM (SELECT "animalId", max("date") AS "lastMilked" FROM "MilkRecord" GROUP BY "animalId") m
WHERE a."animalType" IS NULL AND m."animalId" = a."id";

UPDATE "Animal" SET "animalType" = 'heifer' WHERE "animalType" IS NULL;

ALTER TABLE "Animal" ALTER COLUMN "animalType" SET NOT NULL;

-- Breeding: a sire on the farm, natural mating; sire details naming AI, AI. Others are left for the herd officer.
UPDATE "Animal" SET "breedingMethod" = 'natural' WHERE "sireId" IS NOT NULL;
UPDATE "Animal" SET "breedingMethod" = 'ai'
WHERE "breedingMethod" IS NULL AND ("sireDetails" ~* '(^|[^[:alnum:]])a\.?i($|[^[:alnum:]])' OR "sireDetails" ~* 'insemin|semen|straw');

-- Vaccinations: the animals each was given to.
CREATE TABLE "VaccinationAnimal" (
    "vaccinationId" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,

    CONSTRAINT "VaccinationAnimal_pkey" PRIMARY KEY ("vaccinationId","animalId")
);

CREATE INDEX "VaccinationAnimal_animalId_idx" ON "VaccinationAnimal"("animalId");

INSERT INTO "VaccinationAnimal" ("vaccinationId", "animalId") SELECT "id", "animalId" FROM "Vaccination";

ALTER TABLE "Vaccination" DROP CONSTRAINT "Vaccination_animalId_fkey";

ALTER TABLE "Vaccination" DROP COLUMN "animalId",
ADD COLUMN     "herdGroup" TEXT,
ADD COLUMN     "vaccineName" TEXT;

-- A vaccine typed before the list existed is "Other", named as it was typed.
UPDATE "Vaccination" SET "vaccineName" = "vaccine", "vaccine" = 'other' WHERE "vaccine" NOT IN ('fmd', 'lsd', 'blanthax');

-- Health records: the animals each was for. One without an animal was for the
-- whole herd: the animals in the herd that day are linked to it.
CREATE TABLE "HealthRecordAnimal" (
    "healthRecordId" TEXT NOT NULL,
    "animalId" TEXT NOT NULL,

    CONSTRAINT "HealthRecordAnimal_pkey" PRIMARY KEY ("healthRecordId","animalId")
);

CREATE INDEX "HealthRecordAnimal_animalId_idx" ON "HealthRecordAnimal"("animalId");

ALTER TABLE "HealthRecord" ADD COLUMN     "herdGroup" TEXT;

INSERT INTO "HealthRecordAnimal" ("healthRecordId", "animalId") SELECT "id", "animalId" FROM "HealthRecord" WHERE "animalId" IS NOT NULL;

UPDATE "HealthRecord" SET "herdGroup" = 'whole_herd' WHERE "animalId" IS NULL;

INSERT INTO "HealthRecordAnimal" ("healthRecordId", "animalId")
SELECT h."id", a."id"
FROM "HealthRecord" h
JOIN "Animal" a
  ON (a."status" = 'active' OR a."exitDate" > h."date")
 AND COALESCE(CASE WHEN a."source" = 'born_on_farm' THEN a."dateOfBirth" ELSE a."acquiredDate" END, '-infinity'::timestamp) <= h."date"
WHERE h."animalId" IS NULL;

ALTER TABLE "HealthRecord" DROP CONSTRAINT "HealthRecord_animalId_fkey";

ALTER TABLE "HealthRecord" DROP COLUMN "animalId";

-- The links: deleting a record removes its links; an animal with records cannot be deleted.
ALTER TABLE "VaccinationAnimal" ADD CONSTRAINT "VaccinationAnimal_vaccinationId_fkey" FOREIGN KEY ("vaccinationId") REFERENCES "Vaccination"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "VaccinationAnimal" ADD CONSTRAINT "VaccinationAnimal_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "HealthRecordAnimal" ADD CONSTRAINT "HealthRecordAnimal_healthRecordId_fkey" FOREIGN KEY ("healthRecordId") REFERENCES "HealthRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "HealthRecordAnimal" ADD CONSTRAINT "HealthRecordAnimal_animalId_fkey" FOREIGN KEY ("animalId") REFERENCES "Animal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
