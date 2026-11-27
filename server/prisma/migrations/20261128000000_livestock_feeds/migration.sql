-- Feeds: the farm's feed formulations (each ingredient of a batch in kg) and
-- the feed given each day to a group of the herd.

CREATE TABLE "FeedFormulation" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "herdGroup" TEXT NOT NULL,
    "feedingRate" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeedFormulation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FeedIngredient" (
    "id" TEXT NOT NULL,
    "formulationId" TEXT NOT NULL,
    "ingredient" TEXT NOT NULL,
    "quantity" DECIMAL(12,2) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FeedIngredient_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Feeding" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "dairy" TEXT,
    "herdGroup" TEXT NOT NULL,
    "feed" TEXT NOT NULL,
    "formulationId" TEXT,
    "feedName" TEXT,
    "quantity" DECIMAL(12,2) NOT NULL,
    "unit" TEXT NOT NULL,
    "animals" INTEGER NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Feeding_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FeedFormulation_name_key" ON "FeedFormulation"("name");

CREATE INDEX "FeedIngredient_formulationId_idx" ON "FeedIngredient"("formulationId");

CREATE INDEX "Feeding_date_idx" ON "Feeding"("date");

CREATE INDEX "Feeding_formulationId_idx" ON "Feeding"("formulationId");

-- Deleting a formulation removes its ingredients; one with feed given from it cannot be deleted.
ALTER TABLE "FeedIngredient" ADD CONSTRAINT "FeedIngredient_formulationId_fkey" FOREIGN KEY ("formulationId") REFERENCES "FeedFormulation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Feeding" ADD CONSTRAINT "Feeding_formulationId_fkey" FOREIGN KEY ("formulationId") REFERENCES "FeedFormulation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
