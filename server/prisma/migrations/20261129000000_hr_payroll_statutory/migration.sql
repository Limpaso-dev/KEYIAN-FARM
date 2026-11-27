-- Payroll with Kenya's statutory deductions (PAYE, NSSF, SHIF, housing
-- levy) worked out on each line, other deductions by name, and the staff
-- details e-slips and P9 forms carry.

ALTER TABLE "Employee" ADD COLUMN     "nssfNumber" TEXT,
ADD COLUMN     "shaNumber" TEXT,
ADD COLUMN     "statutoryDeductions" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Payroll" ADD COLUMN     "grossPay" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "statutory" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "nssf" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "shif" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "housingLevy" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "taxablePay" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "taxCharged" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "personalRelief" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "paye" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "otherDeductions" DECIMAL(18,2) NOT NULL DEFAULT 0;

CREATE TABLE "PayrollDeduction" (
    "id" TEXT NOT NULL,
    "payrollId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PayrollDeduction_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PayrollDeduction_payrollId_idx" ON "PayrollDeduction"("payrollId");

ALTER TABLE "PayrollDeduction" ADD CONSTRAINT "PayrollDeduction_payrollId_fkey" FOREIGN KEY ("payrollId") REFERENCES "Payroll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The deductions entered before, as one figure, become one other deduction.
INSERT INTO "PayrollDeduction" ("id", "payrollId", "name", "amount", "position")
SELECT gen_random_uuid()::text, "id", 'Deductions', "deductions", 0 FROM "Payroll" WHERE "deductions" > 0;

UPDATE "Payroll" SET "otherDeductions" = "deductions";

-- Salaries already paid stay as they were paid, without statutory deductions.
UPDATE "Payroll" SET "statutory" = false, "grossPay" = "basicSalary" + "allowances" WHERE "status" = 'paid';

-- Lines not yet paid keep a gross pay of 0 here: the server works their
-- statutory deductions out when it starts (modules/hr/payroll.js).
